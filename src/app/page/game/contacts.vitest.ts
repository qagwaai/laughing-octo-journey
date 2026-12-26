import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveLocaleCode } from '../../i18n/locale';
import type {
  Contact,
  ContactListFailure,
  ContactListQuery,
  ContactListResult,
  ContactListSuccess,
} from '../../model/contact-list';
import { LIGHT_SPEED_KM_S, type CommunicationsScope } from '../../model/npc-call';
import type { ShipSummary } from '../../model/ship-list';
import { ContactService } from '../../services/contact.service';
import { FirstCallProgressService } from '../../services/first-call-progress.service';
import { isLiveCallPhase, NpcCallService, type ActiveCall } from '../../services/npc-call.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import ContactsPage from './contacts';

interface Pending {
  query: ContactListQuery;
  respond: (result: ContactListResult) => void;
  cancel: ReturnType<typeof vi.fn>;
}

describe('ContactsPage', () => {
  let fixture: ComponentFixture<ContactsPage>;
  let session: SessionService;
  let requests: Pending[];
  const connected = signal(true);
  const activeCall = signal<ActiveCall | null>(null);
  const callScope = signal<CommunicationsScope | null>(null);
  const dial = vi.fn(() => true);
  const contact = (
    npcId: string,
    name = npcId,
    status: Contact['status'] = 'available',
    call: Partial<Contact> = {},
  ): Contact => ({
    npcId,
    name,
    status,
    saved: true,
    callable: false,
    callReason: 'not-callable',
    distanceKm: null,
    oneWaySeconds: null,
    ...call,
  });
  const callable = (npcId: string, name: string, distanceKm: number) =>
    contact(npcId, name, 'available', {
      callable: true,
      callReason: null,
      distanceKm,
      oneWaySeconds: distanceKm / LIGHT_SPEED_KM_S,
    });
  const ship = (id: string) =>
    ({ id, name: `Ship ${id}`, model: 'pod', tier: 1, spatial: { x: 0 } }) as unknown as ShipSummary;
  const liveCall = (npcId: string): ActiveCall => ({
    callId: '0f8fad5b-d9cb-469f-a165-70867728950e',
    npcId,
    captainName: 'Jax',
    phase: 'answered',
    revision: 2,
    distanceKm: 100,
    oneWaySeconds: 100 / LIGHT_SPEED_KM_S,
    line: null,
    choices: [],
    notice: null,
    failure: null,
    lastReply: null,
  });
  const navigate = vi.fn();
  const respond = (index: number, patch: Partial<ContactListSuccess> = {}) => {
    const request = requests[index];
    request.respond({
      success: true,
      message: 'ok',
      playerName: request.query.playerName,
      characterId: request.query.characterId,
      correlationId: `test-${index}`,
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: request.query.characterId },
      contacts: [contact('npc-a', 'Elias')],
      relationshipCount: 1,
      total: 1,
      offset: request.query.offset ?? 0,
      limit: 10,
      hasMore: false,
      ...patch,
    });
    fixture.detectChanges();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const page = () => fixture.componentInstance;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    setActiveLocaleCode('en');
    requests = [];
    connected.set(true);
    activeCall.set(null);
    callScope.set(null);
    dial.mockClear();
    navigate.mockReset();
    TestBed.configureTestingModule({
      imports: [ContactsPage],
      providers: [
        provideRouter([]),
        { provide: SocketService, useValue: { getIsConnected: connected, connect: vi.fn(), serverUrl: 'mock' } },
        {
          provide: NpcCallService,
          useValue: {
            call: activeCall,
            active: computed(() => {
              const call = activeCall();
              return !!call && isLiveCallPhase(call.phase);
            }),
            currentScope: callScope,
            dial,
          },
        },
        {
          provide: ContactService,
          useValue: {
            listContacts: (query: ContactListQuery, callback: Pending['respond']) => {
              const pending = { query, respond: callback, cancel: vi.fn() };
              requests.push(pending);
              return pending.cancel;
            },
          },
        },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(navigate);
    session = TestBed.inject(SessionService);
    session.setSessionKey('session');
    session.setPlayerName('Pilot');
    session.setActiveCharacter({ id: 'a', characterName: 'Character A' });
    fixture = TestBed.createComponent(ContactsPage);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    setActiveLocaleCode('en');
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('loads the active character, names unavailable contacts and marks the rail active', () => {
    expect(requests[0].query).toEqual({
      playerName: 'Pilot',
      sessionKey: 'session',
      characterId: 'a',
      search: '',
      offset: 0,
      limit: 10,
    });
    expect(text()).toContain('Loading contacts...');
    respond(0, {
      contacts: [contact('npc-2', 'Latest Sal', 'unavailable'), contact('npc-1', 'Elias')],
      total: 2,
      relationshipCount: 2,
    });
    expect(text()).toContain('Character A');
    expect(text()).toContain('Latest Sal');
    expect(text()).toContain('Unavailable');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('button[aria-current="page"]')?.getAttribute('aria-label'),
    ).toBe('Message Center');
    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('app-message-center-nav [aria-current="page"]')
        ?.textContent?.trim(),
    ).toBe('Contacts');
  });

  it('distinguishes no relationships from a successful search with no matches', () => {
    respond(0, { contacts: [], relationshipCount: 0, total: 0 });
    expect(text()).toContain('This character has no contacts yet.');
    page()['onSearchInput']('No match');
    vi.advanceTimersByTime(300);
    respond(1, { contacts: [], relationshipCount: 2, total: 0 });
    expect(text()).toContain('No contacts match your search.');
    expect(text()).not.toContain('This character has no contacts yet.');
  });

  it('invalidates old replies immediately while debouncing, and refresh flushes the visible literal search once', () => {
    const old = requests[0];
    page()['onSearchInput']('a');
    page()['onSearchInput']('  [Elias]  ');
    expect(old.cancel).toHaveBeenCalled();
    respond(0);
    expect(page()['contacts']()).toEqual([]);
    vi.advanceTimersByTime(299);
    expect(requests).toHaveLength(1);
    page()['refresh']();
    expect(requests[1].query).toMatchObject({ search: '  [Elias]  ', offset: 0 });
    vi.advanceTimersByTime(300);
    expect(requests).toHaveLength(2);
  });

  it('uses effective paging, suppresses double submits, keeps rows on load-more failure and retries that offset', () => {
    respond(0, { contacts: [contact('1'), contact('2')], relationshipCount: 3, total: 3, limit: 2, hasMore: true });
    page()['loadMore']();
    page()['loadMore']();
    expect(requests).toHaveLength(2);
    expect(requests[1].query.offset).toBe(2);
    requests[1].respond({ success: false, clientError: 'timeout' });
    fixture.detectChanges();
    expect(page()['contacts']()).toHaveLength(2);
    expect(text()).toContain('timed out');
    page()['loadMore']();
    expect(requests[2].query.offset).toBe(2);
    respond(2, { contacts: [contact('3')], relationshipCount: 3, total: 3 });
    expect(page()['contacts']()).toHaveLength(3);
    expect(page()['hasMore']()).toBe(false);
  });

  it('deduplicates shifted pages, updates names, and offers refresh without fabricating completeness', () => {
    respond(0, { contacts: [contact('a', 'Old name')], relationshipCount: 3, total: 3, limit: 1, hasMore: true });
    page()['loadMore']();
    respond(1, {
      contacts: [contact('a', 'New name', 'unavailable')],
      relationshipCount: 3,
      total: 3,
      limit: 1,
      hasMore: true,
    });
    expect(page()['contacts']()).toEqual([contact('a', 'New name', 'unavailable')]);
    expect(page()['hasMore']()).toBe(false);
    expect(text()).toContain('Contacts changed while paging.');
    page()['refresh']();
    expect(requests[2].query.offset).toBe(0);
    expect(page()['contacts']()).toEqual([]);
  });

  it('isolates A -> B -> A, including replies delivered by an already cancelled callback', () => {
    session.setActiveCharacter({ id: 'b', characterName: 'Character B' });
    expect(page()['contacts']()).toEqual([]);
    fixture.detectChanges();
    expect(requests[0].cancel).toHaveBeenCalled();
    expect(requests[1].query.characterId).toBe('b');
    respond(1, { contacts: [], total: 0, relationshipCount: 0 });
    respond(0);
    expect(page()['contacts']()).toEqual([]);
    session.setActiveCharacter({ id: 'a', characterName: 'Character A' });
    fixture.detectChanges();
    respond(0);
    expect(page()['contacts']()).toEqual([]);
    respond(2);
    expect(page()['contacts']()).toEqual([contact('npc-a', 'Elias')]);
  });

  it('clears loaded A immediately on a character switch and never uses browser contacts as a fallback', () => {
    respond(0);
    session.setActiveCharacter({ id: 'b', characterName: 'Character B' });
    expect(page()['contacts']()).toEqual([]);
    fixture.detectChanges();
    expect(page()['loading']()).toBe(true);
    expect(text()).not.toContain('Elias');
    requests[1].respond({ success: false, clientError: 'invalid-response' });
    fixture.detectChanges();
    expect(text()).toContain('invalid contacts data');
    expect(text()).not.toContain('no contacts yet');
  });

  it('invalidates old-session requests, clears on disconnect and loads current data on reconnect', () => {
    respond(0);
    connected.set(false);
    fixture.detectChanges();
    expect(page()['contacts']()).toEqual([]);
    expect(text()).toContain('Disconnected');
    connected.set(true);
    fixture.detectChanges();
    expect(requests[1].query.offset).toBe(0);
    session.setSessionKey('new-session');
    fixture.detectChanges();
    respond(1);
    expect(page()['contacts']()).toEqual([]);
    expect(requests[2].query.sessionKey).toBe('new-session');
  });

  it('reconnects using the visible search rather than a pre-debounce query', () => {
    page()['onSearchInput']('New search');
    connected.set(false);
    fixture.detectChanges();
    connected.set(true);
    fixture.detectChanges();
    expect(requests[1].query.search).toBe('New search');
    vi.advanceTimersByTime(300);
    expect(requests).toHaveLength(2);
  });

  it('uses the typed server reason even if a permitted extension collides with local error fields', () => {
    const failure: ContactListFailure & { clientError: string } = {
      success: false,
      message: 'server detail',
      reason: 'internal-error',
      clientError: 'extension-value',
      playerName: 'Pilot',
      characterId: 'a',
      correlationId: 'test',
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: 'a' },
      contacts: [],
      relationshipCount: 0,
      total: 0,
      offset: 0,
      limit: 10,
      hasMore: false,
    };
    requests[0].respond(failure);
    fixture.detectChanges();
    expect(text()).toContain('Contacts could not be loaded. Please retry.');
    expect(page()['error']()).toBeTruthy();
  });

  it('shows explicit typed errors and only offers sign-in for a matched invalid-session result', () => {
    requests[0].respond({
      success: false,
      message: 'failure',
      reason: 'invalid-session',
      playerName: 'Pilot',
      contacts: [],
      relationshipCount: 0,
      total: 0,
      offset: 0,
      limit: 10,
      hasMore: false,
      correlationId: 'test',
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: 'a' },
    });
    fixture.detectChanges();
    expect(text()).toContain('Sign in again');
    expect(text()).not.toContain('no contacts yet');
    page()['signIn']();
    expect(session.getSessionKey()).toBeNull();
    expect(navigate).toHaveBeenCalledWith([{ outlets: { left: ['login'] } }], { preserveFragment: true });
  });

  it('localizes controls, count, unavailable status and no-match text without translating NPC identities', () => {
    setActiveLocaleCode('it');
    respond(0, { contacts: [contact('a', 'Latest Sal', 'unavailable')] });
    expect(text()).toContain('Contatti');
    expect(text()).toContain('Aggiorna');
    expect(text()).toContain('Non disponibile');
    expect(text()).toContain('Latest Sal');
    expect(text()).toContain('1 mostrati; 1 contatti corrispondenti');
    page()['onSearchInput']('zzz');
    vi.advanceTimersByTime(300);
    respond(1, { contacts: [], relationshipCount: 1, total: 0 });
    expect(text()).toContain('Nessun contatto corrisponde alla ricerca.');
  });

  it('cancels pending requests/debounce on destruction', () => {
    page()['onSearchInput']('pending');
    const pending = requests[0];
    fixture.destroy();
    vi.advanceTimersByTime(300);
    expect(requests).toHaveLength(1);
    expect(pending.cancel).toHaveBeenCalled();
    pending.respond({ success: false, clientError: 'timeout' });
    expect(page()['error']()).toBeNull();
  });

  it('sends the active ship for call eligibility, ignores flight updates and reloads on first-call progress', () => {
    page()['onSearchInput']('Ja');
    vi.advanceTimersByTime(300);
    respond(1);
    session.setActiveShip(ship('ship-1'));
    fixture.detectChanges();
    expect(requests[2].query).toEqual({
      playerName: 'Pilot',
      sessionKey: 'session',
      characterId: 'a',
      shipId: 'ship-1',
      search: 'Ja',
      offset: 0,
      limit: 10,
    });
    respond(2);
    session.forceUpdateActiveShipSpatial('ship-1', { x: 5 } as unknown as ShipSummary['spatial']);
    fixture.detectChanges();
    expect(requests).toHaveLength(3);
    TestBed.inject(FirstCallProgressService).notifyContactsChanged();
    fixture.detectChanges();
    expect(requests[3].query).toMatchObject({ shipId: 'ship-1', search: 'Ja', offset: 0 });
  });

  it('enables Video Call only for callable contacts, explains disabled ones and opens Calls after dialing', () => {
    callScope.set({ playerName: 'Pilot', sessionKey: 'session', characterId: 'a', shipId: 'ship-1' });
    respond(0, {
      contacts: [
        callable('npc-jax', 'Jax', 100),
        contact('npc-far', 'Far Captain', 'available', {
          callReason: 'out-of-range',
          distanceKm: 700_000,
          oneWaySeconds: 700_000 / LIGHT_SPEED_KM_S,
        }),
        contact('npc-gone', 'Gone', 'unavailable', { callReason: 'unavailable' }),
      ],
      relationshipCount: 3,
      total: 3,
    });
    const row = (npcId: string) => (fixture.nativeElement as HTMLElement).querySelector(`li[data-npc-id="${npcId}"]`)!;
    const button = (npcId: string) =>
      row(npcId).querySelector<HTMLButtonElement>('[data-testid="contact-video-call"]')!;
    const hint = (npcId: string) => row(npcId).querySelector('[data-testid="contact-call-hint"]')?.textContent?.trim();
    expect(button('npc-jax').disabled).toBe(false);
    expect(button('npc-jax').getAttribute('aria-label')).toBe('Video call Jax');
    expect(row('npc-jax').textContent).toContain('100 km away, 0.334 ms one-way signal delay');
    expect(hint('npc-jax')).toBeUndefined();
    expect(button('npc-far').disabled).toBe(true);
    expect(hint('npc-far')).toBe(
      'Out of range: live video calls reach two light-seconds (599,584.916 km). ' +
        'Asynchronous messaging is forthcoming; nothing is sent or queued.',
    );
    expect(row('npc-far').textContent).toContain('700,000 km away, 2.33 s one-way signal delay');
    expect(button('npc-gone').disabled).toBe(true);
    expect(hint('npc-gone')).toBe('This contact is unavailable for calls.');
    button('npc-far').click();
    expect(dial).not.toHaveBeenCalled();
    button('npc-jax').click();
    expect(dial).toHaveBeenCalledExactlyOnceWith({ npcId: 'npc-jax', name: 'Jax' });
    expect(navigate).toHaveBeenCalledWith([{ outlets: { left: ['message-center', 'calls'] } }], {
      preserveFragment: true,
      state: { playerName: 'Pilot', joinCharacter: session.activeCharacter() },
    });
  });

  it('explains wrong-speaker and unconfirmed-position rows without a range or a dial', () => {
    callScope.set({ playerName: 'Pilot', sessionKey: 'session', characterId: 'a', shipId: 'ship-1' });
    respond(0, {
      contacts: [
        contact('npc-jax', 'Jax', 'available', { callReason: 'wrong-speaker' }),
        contact('npc-lost', 'Lost Captain', 'available', { callReason: 'position-unavailable' }),
      ],
      relationshipCount: 2,
      total: 2,
    });
    const row = (npcId: string) => (fixture.nativeElement as HTMLElement).querySelector(`li[data-npc-id="${npcId}"]`)!;
    const button = (npcId: string) =>
      row(npcId).querySelector<HTMLButtonElement>('[data-testid="contact-video-call"]')!;
    const hint = (npcId: string) => row(npcId).querySelector('[data-testid="contact-call-hint"]')?.textContent?.trim();
    expect(button('npc-jax').disabled).toBe(true);
    expect(hint('npc-jax')).toBe('Only the character assigned to this call can place it.');
    expect(button('npc-lost').disabled).toBe(true);
    expect(hint('npc-lost')).toBe('Position unavailable: the distance to this contact cannot be confirmed.');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="contact-range"]')).toBeNull();
    button('npc-jax').click();
    expect(dial).not.toHaveBeenCalled();
  });

  it('shows In call with a return action for the live contact and blocks a second call', () => {
    callScope.set({ playerName: 'Pilot', sessionKey: 'session', characterId: 'a', shipId: 'ship-1' });
    respond(0, {
      contacts: [callable('npc-jax', 'Jax', 100), callable('npc-sal', 'Sal', 200)],
      relationshipCount: 2,
      total: 2,
    });
    activeCall.set(liveCall('npc-jax'));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const jax = root.querySelector('li[data-npc-id="npc-jax"]')!;
    const sal = root.querySelector('li[data-npc-id="npc-sal"]')!;
    expect(jax.querySelector('[data-testid="contact-in-call"]')?.textContent).toBe('In call');
    expect(jax.querySelector('[data-testid="contact-video-call"]')).toBeNull();
    expect(sal.querySelector<HTMLButtonElement>('[data-testid="contact-video-call"]')!.disabled).toBe(true);
    expect(sal.querySelector('[data-testid="contact-call-hint"]')?.textContent?.trim()).toBe(
      'Finish the current call before starting another.',
    );
    jax.querySelector<HTMLButtonElement>('[data-testid="contact-return-to-call"]')!.click();
    expect(dial).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(
      [{ outlets: { left: ['message-center', 'calls'] } }],
      expect.objectContaining({ preserveFragment: true }),
    );
  });

  it('localizes call reasons and the Video Call action in Italian', () => {
    setActiveLocaleCode('it');
    callScope.set({ playerName: 'Pilot', sessionKey: 'session', characterId: 'a', shipId: 'ship-1' });
    respond(0, { contacts: [contact('npc-jax', 'Jax', 'available', { callReason: 'ship-required' })] });
    const row = (fixture.nativeElement as HTMLElement).querySelector('li[data-npc-id="npc-jax"]')!;
    expect(row.querySelector('[data-testid="contact-video-call"]')?.textContent?.trim()).toBe('Videochiamata');
    expect(row.querySelector('[data-testid="contact-call-hint"]')?.textContent?.trim()).toBe(
      'Seleziona una nave attiva per effettuare videochiamate.',
    );
  });
});
