import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  LIGHT_SPEED_KM_S,
  NPC_CALL_REQUEST_EVENT,
  NPC_CALL_RESPONSE_EVENT,
  type CallLogEntry,
  type CallLogQuery,
  type CallLogResult,
  type CommunicationsFailureReason,
  type NpcCall,
  type NpcCallChoice,
  type NpcCallRequest,
} from '../model/npc-call';
import type { DialogueMode } from '../model/session';
import type { ShipSummary } from '../model/ship-list';
import { CallLogService } from './call-log.service';
import { FirstCallProgressService } from './first-call-progress.service';
import {
  NPC_CALL_DIAL_ATTEMPTS,
  NPC_CALL_LAGGING_AFTER_MS,
  NPC_CALL_REQUEST_TIMEOUT_MS,
  NpcCallService,
} from './npc-call.service';
import { SessionService } from './session.service';
import { SocketService } from './socket.service';

interface LogRequest {
  query: CallLogQuery;
  respond: (result: CallLogResult) => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHOICES: NpcCallChoice[] = [
  { choiceId: 'repairs', text: 'Where can I get repairs?' },
  { choiceId: 'tow', text: 'Can you tow me?' },
  { choiceId: 'goodbye', text: 'Goodbye' },
];
const RECOVERED: CallLogEntry = {
  callId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  characterId: 'char-1',
  shipId: 'ship-1',
  speakerName: 'Pilot One',
  npcId: 'npc-jax',
  captainName: 'Jax',
  startedAt: '2026-12-22T10:00:00Z',
  answeredAt: '2026-12-22T10:00:01Z',
  outcome: 'answered',
};

describe('NpcCallService', () => {
  let service: NpcCallService;
  let session: SessionService;
  let sent: NpcCallRequest[];
  let listeners: Set<(value: unknown) => void>;
  let logRequests: LogRequest[];
  let notify: MockInstance<() => void>;
  const connected = signal(true);
  const dialogueMode = signal<DialogueMode | null>('authored-only');
  const ship = (id: string) =>
    ({ id, name: `Ship ${id}`, model: 'pod', tier: 1, spatial: { x: 0 } }) as unknown as ShipSummary;
  const last = () => sent[sent.length - 1];
  const broadcast = (value: unknown) => {
    for (const listener of [...listeners]) listener(value);
  };
  const respond = (request: NpcCallRequest, call: Partial<NpcCall> = {}, envelope: Record<string, unknown> = {}) =>
    broadcast({
      success: true,
      message: 'ok',
      characterId: request.characterId,
      shipId: request.shipId,
      correlationId: request.correlationId,
      requestIdentity: request.requestIdentity,
      call: {
        callId: request.callId,
        npcId: request.npcId,
        state: 'connecting',
        revision: 0,
        distanceKm: 100,
        oneWaySeconds: 100 / LIGHT_SPEED_KM_S,
        line: null,
        choices: [],
        notice: null,
        ...call,
      },
      ...envelope,
    });
  const fail = (request: NpcCallRequest, reason: CommunicationsFailureReason) =>
    broadcast({
      success: false,
      message: 'not delivered',
      reason,
      correlationId: request.correlationId,
      requestIdentity: request.requestIdentity,
    });
  const logPage = (entries: CallLogEntry[] = []): CallLogResult => ({
    success: true,
    message: 'ok',
    characterId: 'char-1',
    shipId: 'ship-1',
    correlationId: 'log',
    requestIdentity: { operation: 'call-log', entityType: 'contact', containerId: 'char-1' },
    entries,
    hasMore: false,
  });
  /** Finishes startup recovery with an empty log, then dials Jax and polls until answered at revision 1. */
  const answer = () => {
    logRequests[0].respond(logPage());
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    respond(last(), { state: 'connecting', revision: 0 });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 1, line: 'Jax here. Your hull looks rough.', choices: CHOICES });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    sent = [];
    listeners = new Set();
    logRequests = [];
    connected.set(true);
    dialogueMode.set('authored-only');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SocketService,
          useValue: {
            getIsConnected: connected,
            dialogueMode,
            on: (event: string, callback: (value: unknown) => void) => {
              expect(event).toBe(NPC_CALL_RESPONSE_EVENT);
              listeners.add(callback);
              return () => listeners.delete(callback);
            },
            emit: (event: string, request: NpcCallRequest) => {
              expect(event).toBe(NPC_CALL_REQUEST_EVENT);
              sent.push(request);
            },
          },
        },
        {
          provide: CallLogService,
          useValue: {
            listCalls: (query: CallLogQuery, respond: LogRequest['respond']) => {
              logRequests.push({ query, respond });
              return vi.fn();
            },
          },
        },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSessionKey('session');
    session.setPlayerName('Pilot');
    session.setActiveCharacter({ id: 'char-1', characterName: 'Pilot One' });
    session.setActiveShip(ship('ship-1'));
    notify = vi.spyOn(TestBed.inject(FirstCallProgressService), 'notifyChanged');
    service = TestBed.inject(NpcCallService);
    TestBed.tick();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('dials a fresh UUID call, polls every 500 ms without overlap and notifies first-call progress once on answer', () => {
    expect(logRequests[0].query).toEqual({
      playerName: 'Pilot',
      sessionKey: 'session',
      characterId: 'char-1',
      shipId: 'ship-1',
      offset: 0,
      limit: 25,
    });
    logRequests[0].respond(logPage());
    expect(service.dial({ npcId: 'npc-jax', name: 'Jax' })).toBe(true);
    const dial = sent[0];
    expect(dial).toMatchObject({
      playerName: 'Pilot',
      sessionKey: 'session',
      characterId: 'char-1',
      shipId: 'ship-1',
      action: 'dial',
      npcId: 'npc-jax',
      locale: 'en',
      requestIdentity: { operation: 'npc-call', entityType: 'contact', containerId: 'char-1' },
    });
    expect(dial.callId).toMatch(UUID);
    expect(service.call()).toMatchObject({ phase: 'dialing', captainName: 'Jax', revision: null });
    expect(service.dial({ npcId: 'npc-sal', name: 'Sal' })).toBe(false);
    respond(dial, { state: 'connecting', revision: 0 });
    expect(service.call()).toMatchObject({ phase: 'connecting', distanceKm: 100 });
    vi.advanceTimersByTime(1000);
    expect(sent.map((request) => request.action)).toEqual(['dial', 'poll']);
    expect(sent[1]).toMatchObject({ callId: dial.callId, npcId: 'npc-jax' });
    respond(sent[1], { state: 'answered', revision: 1, line: 'Jax here.', choices: CHOICES });
    expect(service.call()).toMatchObject({ phase: 'answered', revision: 1, line: 'Jax here.', choices: CHOICES });
    expect(service.canReply()).toBe(true);
    expect(notify).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 1, line: 'Jax here.', choices: CHOICES });
    expect(notify).toHaveBeenCalledOnce();
    expect(sent.filter((request) => request.action === 'dial')).toHaveLength(1);
  });

  it('replies with the current revision, polls pending replies, discards stale snapshots and ends with the goodbye line', () => {
    answer();
    expect(service.reply('repairs')).toBe(true);
    const reply = last();
    expect(reply).toMatchObject({ action: 'reply', revision: 1, choiceId: 'repairs' });
    expect(reply).not.toHaveProperty('question');
    expect(service.canReply()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(last()).toBe(reply);
    respond(reply, { state: 'pending', revision: 2, line: null, choices: [] });
    expect(service.call()).toMatchObject({
      phase: 'pending',
      line: null,
      choices: [],
      lastReply: 'Where can I get repairs?',
    });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 1, line: 'Jax here.', choices: CHOICES });
    expect(service.call()).toMatchObject({ phase: 'pending', revision: 2 });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 3, line: 'Vesta Yard can patch you.', choices: CHOICES });
    expect(service.call()).toMatchObject({ phase: 'answered', revision: 3, line: 'Vesta Yard can patch you.' });
    expect(service.reply('goodbye')).toBe(true);
    respond(last(), { state: 'hung-up', revision: 4, line: 'Fly safe.', choices: [] });
    expect(service.call()).toMatchObject({ phase: 'hung-up', line: 'Fly safe.', choices: [], lastReply: 'Goodbye' });
    expect(service.active()).toBe(false);
    const count = sent.length;
    vi.advanceTimersByTime(5000);
    expect(sent).toHaveLength(count);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('offers one trimmed question per answered revision only in ai-assisted mode and keeps authored choices on failure', () => {
    answer();
    expect(service.questionsEnabled()).toBe(false);
    expect(service.ask('Which station can repair me?')).toBe(false);
    dialogueMode.set('ai-assisted');
    expect(service.ask('   ')).toBe(false);
    expect(service.ask('x'.repeat(241))).toBe(false);
    expect(service.ask('  Which station can repair me?  ')).toBe(true);
    expect(last()).toMatchObject({ action: 'reply', revision: 1, question: 'Which station can repair me?' });
    expect(last()).not.toHaveProperty('choiceId');
    expect(service.ask('Again?')).toBe(false);
    respond(last(), { state: 'pending', revision: 2, line: null, choices: [] });
    expect(service.ask('Again?')).toBe(false);
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 3, line: 'Vesta Yard.', choices: CHOICES });
    expect(service.ask('y'.repeat(240))).toBe(true);
    fail(last(), 'ai-unavailable');
    expect(service.status()).toEqual({ kind: 'ai-unavailable', reason: null });
    expect(service.call()).toMatchObject({ phase: 'answered', revision: 3, choices: CHOICES });
    expect(service.reply('tow')).toBe(true);
    fail(last(), 'off-topic');
    expect(service.status()).toEqual({ kind: 'off-topic', reason: null });
    expect(service.canReply()).toBe(true);
  });

  it('cancels before answer without advancing the mission and stops polling', () => {
    logRequests[0].respond(logPage());
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    respond(last(), { state: 'connecting', revision: 0 });
    service.hangUp();
    const hangUp = last();
    expect(hangUp).toMatchObject({ action: 'hang-up', callId: sent[0].callId });
    expect(service.hangingUp()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(last()).toBe(hangUp);
    respond(hangUp, { state: 'cancelled', revision: 1 });
    expect(service.call()).toMatchObject({ phase: 'cancelled' });
    expect(service.hangingUp()).toBe(false);
    expect(service.active()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(last()).toBe(hangUp);
    expect(notify).not.toHaveBeenCalled();
    service.dismiss();
    expect(service.call()).toBeNull();
  });

  it('fails an ineligible dial with its reason and treats refused and disconnected calls as terminal', () => {
    logRequests[0].respond(logPage());
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    fail(last(), 'out-of-range');
    expect(service.call()).toMatchObject({ phase: 'failed', failure: 'out-of-range' });
    expect(service.active()).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(1);
    expect(service.dial({ npcId: 'npc-jax', name: 'Jax' })).toBe(true);
    expect(last().callId).not.toBe(sent[0].callId);
    respond(last(), { state: 'connecting', revision: 0 });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'refused', revision: 1, notice: 'unavailable' });
    expect(service.call()).toMatchObject({ phase: 'refused', notice: 'unavailable' });
    expect(notify).not.toHaveBeenCalled();
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    respond(last(), { state: 'connecting', revision: 0 });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'answered', revision: 1, choices: CHOICES });
    vi.advanceTimersByTime(500);
    respond(last(), { state: 'disconnected', revision: 2, notice: 'out-of-range', choices: [] });
    expect(service.call()).toMatchObject({ phase: 'disconnected', notice: 'out-of-range' });
    expect(service.reply('repairs')).toBe(false);
  });

  it('retries an unanswered dial with the same callId and fresh correlations, then fails with timeout', () => {
    logRequests[0].respond(logPage());
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    vi.advanceTimersByTime(NPC_CALL_LAGGING_AFTER_MS + 500);
    expect(service.lagging()).toBe(true);
    vi.advanceTimersByTime(NPC_CALL_REQUEST_TIMEOUT_MS * NPC_CALL_DIAL_ATTEMPTS);
    const dials = sent.filter((request) => request.action === 'dial');
    expect(dials).toHaveLength(NPC_CALL_DIAL_ATTEMPTS);
    expect(new Set(dials.map((request) => request.callId)).size).toBe(1);
    expect(new Set(dials.map((request) => request.correlationId)).size).toBe(NPC_CALL_DIAL_ATTEMPTS);
    expect(service.call()).toMatchObject({ phase: 'failed', failure: 'timeout' });
    expect(service.lagging()).toBe(false);
  });

  it('rejects matched success envelopes that do not echo the scope and ignores other correlations', () => {
    logRequests[0].respond(logPage());
    service.dial({ npcId: 'npc-jax', name: 'Jax' });
    respond(last(), { state: 'connecting' }, { correlationId: 'someone-else' });
    expect(service.call()?.phase).toBe('dialing');
    respond(last(), { state: 'connecting' }, { shipId: 'ship-2' });
    expect(service.call()).toMatchObject({ phase: 'failed', failure: 'invalid-response' });
  });

  it('pauses polling while offline, resumes on reconnect and ends locally when hung up offline', () => {
    answer();
    vi.advanceTimersByTime(500);
    const inFlight = last();
    connected.set(false);
    TestBed.tick();
    expect(service.offline()).toBe(true);
    expect(service.canReply()).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(last()).toBe(inFlight);
    respond(inFlight, { state: 'disconnected', revision: 2, notice: 'out-of-range' });
    expect(service.call()?.phase).toBe('answered');
    connected.set(true);
    TestBed.tick();
    vi.advanceTimersByTime(500);
    expect(last()).not.toBe(inFlight);
    expect(last()).toMatchObject({ action: 'poll', callId: inFlight.callId });
    connected.set(false);
    TestBed.tick();
    service.hangUp();
    expect(service.call()).toMatchObject({ phase: 'ended' });
    expect(service.active()).toBe(false);
  });

  it("recovers this ship's live call from the log, hidden until a poll confirms it, without re-notifying an answer", () => {
    logRequests[0].respond(
      logPage([{ ...RECOVERED, callId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', shipId: 'ship-2' }, RECOVERED]),
    );
    expect(service.call()).toBeNull();
    expect(sent).toHaveLength(1);
    expect(last()).toMatchObject({ action: 'poll', callId: RECOVERED.callId, npcId: 'npc-jax', shipId: 'ship-1' });
    respond(last(), { state: 'answered', revision: 4, line: 'Still here.', choices: CHOICES });
    expect(service.call()).toMatchObject({
      callId: RECOVERED.callId,
      captainName: 'Jax',
      phase: 'answered',
      revision: 4,
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it('silently clears a recovered call whose first poll is terminal and refreshes the log', () => {
    const revision = service.logRevision();
    logRequests[0].respond(logPage([{ ...RECOVERED, outcome: 'connecting', answeredAt: null }]));
    respond(last(), { state: 'disconnected', revision: 3, notice: 'expired' });
    expect(service.call()).toBeNull();
    expect(service.logRevision()).toBe(revision + 1);
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it('hangs up the live call with the previous ship scope when the active ship changes', () => {
    answer();
    const callId = sent[0].callId;
    session.setActiveShip(ship('ship-2'));
    TestBed.tick();
    expect(last()).toMatchObject({ action: 'hang-up', callId, shipId: 'ship-1', characterId: 'char-1' });
    expect(service.call()).toBeNull();
    expect(logRequests[1].query).toMatchObject({ shipId: 'ship-2' });
    const count = sent.length;
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(count);
  });

  it('updates the live distance from same-revision polls, then stops polling after an out-of-range disconnect', () => {
    answer();
    const revision = service.logRevision();
    vi.advanceTimersByTime(500);
    respond(last(), {
      state: 'answered',
      revision: 1,
      distanceKm: 450_000,
      oneWaySeconds: 450_000 / LIGHT_SPEED_KM_S,
      line: 'Jax here. Your hull looks rough.',
      choices: CHOICES,
    });
    expect(service.call()).toMatchObject({
      phase: 'answered',
      revision: 1,
      distanceKm: 450_000,
      line: 'Jax here. Your hull looks rough.',
    });
    expect(service.canReply()).toBe(true);
    vi.advanceTimersByTime(500);
    respond(last(), {
      state: 'disconnected',
      revision: 2,
      distanceKm: 600_000,
      oneWaySeconds: 600_000 / LIGHT_SPEED_KM_S,
      notice: 'out-of-range',
    });
    expect(service.call()).toMatchObject({
      phase: 'disconnected',
      notice: 'out-of-range',
      distanceKm: 600_000,
      choices: [],
    });
    expect(service.active()).toBe(false);
    expect(service.canReply()).toBe(false);
    expect(service.logRevision()).toBe(revision + 1);
    const count = sent.length;
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(count);
    expect(notify).toHaveBeenCalledOnce();
  });

  it('releases a live call with the previous speaker and never adopts it for another character on the same ship', () => {
    answer();
    vi.advanceTimersByTime(500);
    const inFlight = last();
    expect(inFlight).toMatchObject({ action: 'poll', characterId: 'char-1' });
    session.setActiveCharacter({ id: 'char-2', characterName: 'Pilot Two' });
    TestBed.tick();
    expect(last()).toMatchObject({
      action: 'hang-up',
      callId: inFlight.callId,
      characterId: 'char-1',
      shipId: 'ship-1',
    });
    expect(service.call()).toBeNull();
    respond(inFlight, { state: 'answered', revision: 2, line: 'Still talking to Pilot One.', choices: CHOICES });
    expect(service.call()).toBeNull();
    expect(logRequests[1].query).toMatchObject({ characterId: 'char-2', shipId: 'ship-1' });
    logRequests[1].respond(logPage([{ ...RECOVERED, callId: inFlight.callId }]));
    expect(service.call()).toBeNull();
    const count = sent.length;
    vi.advanceTimersByTime(2000);
    expect(sent).toHaveLength(count);
    expect(service.dial({ npcId: 'npc-jax', name: 'Jax' })).toBe(true);
    expect(last()).toMatchObject({ action: 'dial', characterId: 'char-2', shipId: 'ship-1' });
    expect(last().callId).not.toBe(inFlight.callId);
    expect(notify).toHaveBeenCalledOnce();
  });
});
