import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveLocaleCode } from '../../i18n/locale';
import type { Contact, ContactListFailure, ContactListQuery, ContactListResult, ContactListSuccess } from '../../model/contact-list';
import { ContactService } from '../../services/contact.service';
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
  const contact = (npcId: string, name = npcId, status: Contact['status'] = 'available'): Contact => ({ npcId, name, status });
  const navigate = vi.fn();
  const respond = (index: number, patch: Partial<ContactListSuccess> = {}) => {
    const request = requests[index];
    request.respond({
      success: true, message: 'ok', playerName: request.query.playerName,
      characterId: request.query.characterId, correlationId: `test-${index}`,
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: request.query.characterId },
      contacts: [contact('npc-a', 'Elias')], relationshipCount: 1, total: 1,
      offset: request.query.offset ?? 0, limit: 10, hasMore: false, ...patch,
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
    navigate.mockReset();
    TestBed.configureTestingModule({
      imports: [ContactsPage],
      providers: [
        provideRouter([]),
        { provide: SocketService, useValue: { getIsConnected: connected, connect: vi.fn(), serverUrl: 'mock' } },
        { provide: ContactService, useValue: {
          listContacts: (query: ContactListQuery, callback: Pending['respond']) => {
            const pending = { query, respond: callback, cancel: vi.fn() };
            requests.push(pending);
            return pending.cancel;
          },
        } },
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
      playerName: 'Pilot', sessionKey: 'session', characterId: 'a', search: '', offset: 0, limit: 10,
    });
    expect(text()).toContain('Loading contacts...');
    respond(0, { contacts: [contact('npc-2', 'Latest Sal', 'unavailable'), contact('npc-1', 'Elias')], total: 2, relationshipCount: 2 });
    expect(text()).toContain('Character A');
    expect(text()).toContain('Latest Sal');
    expect(text()).toContain('Unavailable');
    expect((fixture.nativeElement as HTMLElement).querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Message Center');
    expect((fixture.nativeElement as HTMLElement).querySelector('app-message-center-nav [aria-current="page"]')?.textContent?.trim()).toBe('Contacts');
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
    respond(1, { contacts: [contact('a', 'New name', 'unavailable')], relationshipCount: 3, total: 3, limit: 1, hasMore: true });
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
      success: false, message: 'server detail', reason: 'internal-error', clientError: 'extension-value',
      playerName: 'Pilot', characterId: 'a', correlationId: 'test',
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: 'a' },
      contacts: [], relationshipCount: 0, total: 0, offset: 0, limit: 10, hasMore: false,
    };
    requests[0].respond(failure);
    fixture.detectChanges();
    expect(text()).toContain('Contacts could not be loaded. Please retry.');
    expect(page()['error']()).toBeTruthy();
  });

  it('shows explicit typed errors and only offers sign-in for a matched invalid-session result', () => {
    requests[0].respond({
      success: false, message: 'failure', reason: 'invalid-session', playerName: 'Pilot',
      contacts: [], relationshipCount: 0, total: 0, offset: 0, limit: 10, hasMore: false,
      correlationId: 'test', requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: 'a' },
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
});
