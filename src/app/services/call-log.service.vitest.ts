import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CALL_LOG_REQUEST_EVENT,
  CALL_LOG_RESPONSE_EVENT,
  type CallLogEntry,
  type CallLogRequest,
} from '../model/npc-call';
import { CALL_LOG_TIMEOUT_MS, CallLogService } from './call-log.service';
import { SocketService } from './socket.service';

describe('CallLogService', () => {
  let service: CallLogService;
  let requests: CallLogRequest[];
  let listeners: Set<(value: unknown) => void>;
  const scope = { playerName: 'Pilot', sessionKey: 'session', characterId: 'char-1', shipId: 'ship-1' };
  const entry = (patch: Partial<Record<keyof CallLogEntry, unknown>> & Record<string, unknown> = {}) => ({
    callId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b', characterId: 'char-2', shipId: 'ship-9', speakerName: 'Wingmate',
    npcId: 'npc-jax', captainName: 'Jax', startedAt: '2026-12-22T10:00:00.000Z', answeredAt: '2026-12-22T10:00:01Z',
    outcome: 'hung-up', ...patch,
  });
  const reply = (request: CallLogRequest, patch: Record<string, unknown> = {}) => {
    const response = {
      success: true, message: 'ok', characterId: request.characterId, shipId: request.shipId,
      correlationId: request.correlationId, requestIdentity: request.requestIdentity,
      entries: [entry()], hasMore: false, ...patch,
    };
    for (const listener of [...listeners]) listener(response);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    listeners = new Set();
    TestBed.configureTestingModule({
      providers: [{
        provide: SocketService,
        useValue: {
          on: (event: string, callback: (value: unknown) => void) => {
            expect(event).toBe(CALL_LOG_RESPONSE_EVENT);
            listeners.add(callback);
            return () => listeners.delete(callback);
          },
          emit: (event: string, request: CallLogRequest) => {
            expect(event).toBe(CALL_LOG_REQUEST_EVENT);
            requests.push(request);
          },
        },
      }],
    });
    service = TestBed.inject(CallLogService);
  });

  afterEach(() => vi.useRealTimers());

  it('sends the speaker scope with a fresh correlation, default paging and limits clamped to 1-100', () => {
    service.listCalls(scope, vi.fn());
    service.listCalls({ ...scope, offset: 25, limit: 500 }, vi.fn());
    service.listCalls({ ...scope, limit: 0 }, vi.fn());
    expect(requests[0]).toMatchObject({
      ...scope, offset: 0, limit: 25, requestIdentity: { operation: 'call-log', entityType: 'contact', containerId: 'char-1' },
    });
    expect(requests[1]).toMatchObject({ offset: 25, limit: 100 });
    expect(requests[2]).toMatchObject({ offset: 0, limit: 1 });
    expect(new Set(requests.map((request) => request.correlationId)).size).toBe(3);
  });

  it('returns fleet-wide entries from other speakers and ships once, then releases listener and timer', () => {
    const callback = vi.fn();
    service.listCalls(scope, callback);
    reply(requests[0], { correlationId: 'stale' });
    reply(requests[0], { requestIdentity: { ...requests[0].requestIdentity, containerId: 'char-2' } });
    expect(callback).not.toHaveBeenCalled();
    reply(requests[0], { entries: [entry(), entry({ callId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', answeredAt: null, outcome: 'cancelled' })], hasMore: true });
    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][0]).toMatchObject({ success: true, hasMore: true, entries: [entry(), { outcome: 'cancelled', answeredAt: null }] });
    expect(listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes typed failures through', () => {
    const callback = vi.fn();
    service.listCalls(scope, callback);
    reply(requests[0], { success: false, reason: 'ship-not-found', entries: undefined, hasMore: undefined });
    expect(callback.mock.calls[0][0]).toMatchObject({ success: false, reason: 'ship-not-found' });
  });

  it.each([
    { shipId: 'ship-2' },
    { characterId: 'char-2' },
    { reason: 'internal-error' },
    { hasMore: undefined },
    { entries: [entry(), entry()] },
    { entries: [entry({ callId: 'call-1' })] },
    { entries: [entry({ outcome: 'ringing' })] },
    { entries: [entry({ startedAt: '22/12/2026' })] },
    { entries: [entry({ answeredAt: '' })] },
    { entries: [entry({ extra: true })] },
    { success: false, reason: 'not-a-reason' },
  ])('reports malformed matched responses as invalid: %j', (patch) => {
    const callback = vi.fn();
    service.listCalls(scope, callback);
    reply(requests[0], patch);
    expect(callback).toHaveBeenCalledExactlyOnceWith({ success: false, clientError: 'invalid-response' });
  });

  it('rejects pages larger than the requested limit', () => {
    const callback = vi.fn();
    service.listCalls({ ...scope, limit: 1 }, callback);
    reply(requests[0], { entries: [entry(), entry({ callId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427' })] });
    expect(callback).toHaveBeenCalledExactlyOnceWith({ success: false, clientError: 'invalid-response' });
  });

  it('times out once and ignores replies after cancel', () => {
    const cancelled = vi.fn();
    const cancel = service.listCalls(scope, cancelled);
    cancel();
    reply(requests[0]);
    expect(cancelled).not.toHaveBeenCalled();
    const timedOut = vi.fn();
    service.listCalls(scope, timedOut);
    vi.advanceTimersByTime(CALL_LOG_TIMEOUT_MS);
    reply(requests[1]);
    expect(timedOut).toHaveBeenCalledExactlyOnceWith({ success: false, clientError: 'timeout' });
    expect(listeners.size).toBe(0);
  });
});
