import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveLocaleCode } from '../../i18n/locale';
import {
  LIGHT_SPEED_KM_S,
  type CallLogEntry,
  type CallLogQuery,
  type CallLogResult,
  type CommunicationsScope,
  type NpcCallChoice,
} from '../../model/npc-call';
import { CallLogService } from '../../services/call-log.service';
import { NpcCallService, type ActiveCall, type CallStatus } from '../../services/npc-call.service';
import { NpcPortraitService } from '../../services/npc-portrait.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import { CallsPanel } from './calls-panel';

const SCOPE: CommunicationsScope = { playerName: 'Pilot', sessionKey: 'session', characterId: 'char-1', shipId: 'ship-1' };
const PORTRAIT = '/images/portraits/angular__medium__short-crop__silver__almond__amber__warm__none__full-beard__brow-left__none.jpeg';
const CHOICES: NpcCallChoice[] = [
  { choiceId: 'repairs', text: 'Where can I get repairs?' },
  { choiceId: 'tow', text: 'Can you tow me?' },
  { choiceId: 'goodbye', text: 'Goodbye' },
];

describe('CallsPanel', () => {
  let fixture: ComponentFixture<CallsPanel>;
  let logRequests: { query: CallLogQuery; respond: (result: CallLogResult) => void }[];
  let portraitRequests: { npcId: string; respond: (src: string | null) => void }[];
  const connected = signal(true);
  const call = signal<ActiveCall | null>(null);
  const scope = signal<CommunicationsScope | null>(SCOPE);
  const replyPending = signal(false);
  const status = signal<CallStatus | null>(null);
  const lagging = signal(false);
  const logRevision = signal(0);
  const offline = signal(false);
  const questionsEnabled = signal(false);
  const calls = {
    call, currentScope: scope, replyPending, hangingUp: signal(false), status, lagging, logRevision, offline, questionsEnabled,
    canReply: computed(() => call()?.phase === 'answered' && !replyPending() && !offline()),
    reply: vi.fn(() => true), ask: vi.fn(() => true), hangUp: vi.fn(), dismiss: vi.fn(), dial: vi.fn(() => true),
  };
  const activeCall = (patch: Partial<ActiveCall> = {}): ActiveCall => ({
    callId: '0f8fad5b-d9cb-469f-a165-70867728950e', npcId: 'npc-jax', captainName: 'Jax', phase: 'answered', revision: 1,
    distanceKm: 100, oneWaySeconds: 100 / LIGHT_SPEED_KM_S, line: null, choices: [], notice: null, failure: null, lastReply: null,
    ...patch,
  });
  const entry = (patch: Partial<CallLogEntry> = {}): CallLogEntry => ({
    callId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b', characterId: 'char-1', shipId: 'ship-1', speakerName: 'Pilot One',
    npcId: 'npc-jax', captainName: 'Jax', startedAt: '2026-12-22T10:00:00Z', answeredAt: '2026-12-22T10:00:01Z', outcome: 'hung-up',
    ...patch,
  });
  const logPage = (entries: CallLogEntry[], hasMore = false): CallLogResult => ({
    success: true, message: 'ok', characterId: 'char-1', shipId: 'ship-1', correlationId: 'log',
    requestIdentity: { operation: 'call-log', entityType: 'contact', containerId: 'char-1' }, entries, hasMore,
  });
  const root = () => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) => root().querySelector<T>(`[data-testid="${id}"]`);
  const render = () => fixture.detectChanges();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setActiveLocaleCode('en');
    logRequests = [];
    portraitRequests = [];
    connected.set(true);
    call.set(null);
    scope.set(SCOPE);
    replyPending.set(false);
    status.set(null);
    lagging.set(false);
    logRevision.set(0);
    offline.set(false);
    questionsEnabled.set(false);
    for (const mock of [calls.reply, calls.ask, calls.hangUp, calls.dismiss, calls.dial]) mock.mockClear();
    TestBed.configureTestingModule({
      imports: [CallsPanel],
      providers: [
        provideRouter([]),
        { provide: SocketService, useValue: { getIsConnected: connected } },
        { provide: NpcCallService, useValue: calls },
        { provide: CallLogService, useValue: {
          listCalls: (query: CallLogQuery, respond: (result: CallLogResult) => void) => {
            logRequests.push({ query, respond });
            return vi.fn();
          },
        } },
        { provide: NpcPortraitService, useValue: {
          loadPortrait: (npcId: string, respond: (src: string | null) => void) => {
            portraitRequests.push({ npcId, respond });
            return vi.fn();
          },
        } },
      ],
    });
    const session = TestBed.inject(SessionService);
    session.setPlayerName('Pilot');
    session.setActiveCharacter({ id: 'char-1', characterName: 'Pilot One' });
    fixture = TestBed.createComponent(CallsPanel);
    render();
  });

  afterEach(() => {
    fixture.destroy();
    setActiveLocaleCode('en');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows the simulated idle state with a Contacts link and the fleet-wide call log for the active ship', () => {
    expect(byTestId('calls-panel')?.textContent).toContain('Simulated video link: portrait and text only.');
    expect(byTestId('call-idle')?.textContent).toContain('No active call.');
    expect(byTestId('call-idle')?.querySelector('a')?.textContent?.trim()).toBe('Open Contacts');
    expect(logRequests[0].query).toEqual({ ...SCOPE, offset: 0, limit: 25 });
    expect(byTestId('call-log-loading')?.textContent).toBe('Loading call log...');
    logRequests[0].respond(logPage([
      entry(),
      entry({ callId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', speakerName: 'Wingmate', answeredAt: null, outcome: 'cancelled' }),
    ], true));
    render();
    const rows = root().querySelectorAll('[data-testid="call-log-table"] tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('data-npc-id')).toBe('npc-jax');
    expect(rows[0].getAttribute('data-outcome')).toBe('hung-up');
    const cells = Array.from(rows[0].querySelectorAll('td'), (cell) => cell.textContent);
    expect(cells.slice(1, 3)).toEqual(['Pilot One', 'Jax']);
    expect(cells[3]).toMatch(/^Hung up, answered /);
    expect(rows[1].querySelectorAll('td')[1].textContent).toBe('Wingmate');
    expect(rows[1].querySelectorAll('td')[3].textContent).toBe('Cancelled');
    byTestId('call-log-more')!.click();
    expect(logRequests[1].query).toEqual({ ...SCOPE, offset: 2, limit: 25 });
  });

  it('shows connecting, then the bust portrait with hang-up over it, the delay estimate, the line and authored replies', () => {
    call.set(activeCall({ phase: 'connecting', revision: 0 }));
    render();
    const section = byTestId('active-call')!;
    expect(section.getAttribute('data-call-phase')).toBe('connecting');
    expect(section.getAttribute('data-npc-id')).toBe('npc-jax');
    expect(byTestId('call-state')?.textContent).toBe('Connecting to Jax...');
    expect(byTestId('call-portrait-placeholder')?.textContent?.trim()).toBe('Connecting...');
    expect(byTestId('call-delay')?.textContent).toBe('Signal delay: 0.334 ms one way, 0.667 ms reply round trip (100 km apart)');
    expect(portraitRequests.map((request) => request.npcId)).toEqual(['npc-jax']);
    portraitRequests[0].respond(PORTRAIT);
    render();
    expect(byTestId('call-portrait')).toBeNull();
    call.set(activeCall({ line: 'Jax here.', choices: CHOICES }));
    render();
    expect(byTestId('call-portrait')?.getAttribute('src')).toBe(PORTRAIT);
    expect(byTestId('call-portrait')?.getAttribute('alt')).toBe('Portrait of Jax');
    const hangUp = root().querySelector<HTMLButtonElement>('.portrait-frame > [data-testid="call-hang-up"]')!;
    expect(hangUp.getAttribute('aria-label')).toBe('Hang up the call with Jax');
    expect(byTestId('call-state')?.textContent).toBe('Connected with Jax.');
    expect(byTestId('call-line')?.textContent).toBe('Jax: Jax here.');
    const choices = Array.from(root().querySelectorAll<HTMLButtonElement>('[data-testid="call-choices"] button'));
    expect(choices.map((button) => button.getAttribute('data-choice-id'))).toEqual(['repairs', 'tow', 'goodbye']);
    expect(byTestId('call-question-form')).toBeNull();
    choices[1].click();
    expect(calls.reply).toHaveBeenCalledExactlyOnceWith('tow');
    hangUp.click();
    expect(calls.hangUp).toHaveBeenCalledOnce();
    expect(portraitRequests).toHaveLength(1);
  });

  it('offers the typed question only in ai-assisted mode and clears it once delivered', () => {
    call.set(activeCall({ line: 'Jax here.', choices: CHOICES }));
    questionsEnabled.set(true);
    render();
    const textarea = byTestId<HTMLTextAreaElement>('call-question')!;
    const ask = byTestId<HTMLButtonElement>('call-ask')!;
    expect(textarea.getAttribute('maxlength')).toBe('240');
    expect(ask.disabled).toBe(true);
    expect(byTestId('call-question-form')?.textContent).toContain('240 characters left');
    textarea.value = '  Which station can repair me?  ';
    textarea.dispatchEvent(new Event('input'));
    render();
    expect(ask.disabled).toBe(false);
    byTestId('call-question-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(calls.ask).toHaveBeenCalledExactlyOnceWith('Which station can repair me?');
    call.set(activeCall({ phase: 'pending', revision: 2, lastReply: 'Which station can repair me?' }));
    render();
    expect(byTestId('call-question-form')).toBeNull();
    expect(byTestId('call-choices')).toBeNull();
    expect(byTestId('call-last-reply')?.textContent).toContain('Which station can repair me?');
    expect(byTestId('call-state')?.textContent).toBe('Waiting for Jax to reply...');
    call.set(activeCall({ revision: 3, line: 'Vesta Yard.', choices: CHOICES, lastReply: 'Which station can repair me?' }));
    render();
    expect(byTestId<HTMLTextAreaElement>('call-question')!.value).toBe('');
  });

  it('grays out the disconnected portrait with an overlay and offers call again or close instead of hang-up', () => {
    call.set(activeCall({ line: 'Jax here.', choices: CHOICES }));
    render();
    portraitRequests[0].respond(PORTRAIT);
    call.set(activeCall({ phase: 'disconnected', revision: 2, notice: 'out-of-range', line: 'Jax here.', choices: [] }));
    render();
    expect(root().querySelector('.portrait-frame')?.classList.contains('disconnected')).toBe(true);
    expect(byTestId('call-portrait')?.getAttribute('src')).toBe(PORTRAIT);
    expect(byTestId('call-disconnected-overlay')?.textContent).toBe('Disconnected');
    expect(byTestId('call-hang-up')).toBeNull();
    expect(byTestId('call-state')?.textContent).toBe('Signal lost. The call with Jax was disconnected.');
    expect(byTestId('call-notice')?.textContent).toContain('Out of range: live video calls reach two light-seconds.');
    expect(byTestId('call-choices')).toBeNull();
    byTestId('call-again')!.click();
    expect(calls.dial).toHaveBeenCalledExactlyOnceWith({ npcId: 'npc-jax', name: 'Jax' });
    byTestId('call-dismiss')!.click();
    expect(calls.dismiss).toHaveBeenCalledOnce();
  });

  it('explains failed calls, reply status, lag and a lost server connection', () => {
    call.set(activeCall({ phase: 'failed', failure: 'first-target-required', revision: null }));
    render();
    expect(byTestId('call-state')?.textContent)
      .toBe('The call to Jax could not be completed. Complete your first target before calling this contact.');
    expect(byTestId('call-status')?.textContent).toBe('');
    call.set(activeCall({ choices: CHOICES }));
    status.set({ kind: 'off-topic', reason: null });
    render();
    expect(byTestId('call-status')?.textContent)
      .toBe('Jax can only discuss station repairs nearby or a tow. Choose a listed reply or rephrase.');
    status.set({ kind: 'reply-failed', reason: 'timeout' });
    render();
    expect(byTestId('call-status')?.textContent).toBe('Your reply was not delivered. The server did not respond in time.');
    status.set(null);
    lagging.set(true);
    render();
    expect(byTestId('call-status')?.textContent).toBe('Signal is lagging. Still trying to reach Jax...');
    offline.set(true);
    render();
    expect(byTestId('call-status')?.textContent).toBe('Connection to the server was lost. The call resumes when you reconnect.');
    expect(root().querySelector<HTMLButtonElement>('[data-choice-id="repairs"]')!.disabled).toBe(true);
  });

  it('refreshes the call log without flicker after call changes, retries errors and requires an active ship', () => {
    logRequests[0].respond(logPage([entry()]));
    render();
    logRevision.set(1);
    render();
    expect(logRequests).toHaveLength(2);
    expect(root().querySelectorAll('[data-testid="call-log-table"] tbody tr')).toHaveLength(1);
    logRequests[1].respond({ success: false, clientError: 'timeout' });
    render();
    expect(byTestId('call-log-error')?.textContent).toBe('The server did not respond in time.');
    (byTestId('call-log-error')!.nextElementSibling as HTMLButtonElement).click();
    expect(logRequests).toHaveLength(3);
    scope.set(null);
    render();
    expect(byTestId('call-log-ship-required')?.textContent).toBe('Select an active ship to place calls and view the call log.');
    expect(byTestId('call-log-table')).toBeNull();
    expect(logRequests).toHaveLength(3);
  });

  it('localizes the active call and the call log in Italian', () => {
    setActiveLocaleCode('it');
    call.set(activeCall({ phase: 'disconnected', revision: 2 }));
    render();
    expect(byTestId('call-disconnected-overlay')?.textContent).toBe('Disconnesso');
    expect(byTestId('call-delay')?.textContent)
      .toBe('Ritardo del segnale: 0,334 ms in una direzione, 0,667 ms andata e ritorno per una risposta (distanza 100 km)');
    logRequests[0].respond(logPage([]));
    render();
    expect(byTestId('call-log-empty')?.textContent).toBe('Nessuna chiamata finora.');
    expect(root().textContent).toContain('Registro chiamate');
  });
});
