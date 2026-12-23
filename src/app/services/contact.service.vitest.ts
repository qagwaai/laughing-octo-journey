import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTACT_LIST_RESPONSE_EVENT,
  type Contact,
  type ContactListRequest,
  type ContactListSuccess,
} from '../model/contact-list';
import { CALL_RANGE_KM, LIGHT_SPEED_KM_S } from '../model/npc-call';
import { CONTACT_LIST_TIMEOUT_MS, ContactService } from './contact.service';
import { SocketService } from './socket.service';

describe('ContactService', () => {
  let service: ContactService;
  let requests: ContactListRequest[];
  let listeners: Set<(value: unknown) => void>;
  const query = { playerName: 'Pilot', sessionKey: 'session', characterId: 'a', offset: 0, limit: 10 };
  const row = (patch: Record<string, unknown> = {}) => ({
    npcId: 'npc-1', name: 'Elias', status: 'available', saved: true, callable: false, callReason: 'not-callable',
    distanceKm: null, oneWaySeconds: null, ...patch,
  }) as unknown as Contact;
  const callableRow = (patch: Record<string, unknown> = {}) => row({
    callable: true, callReason: null, distanceKm: 1200.5, oneWaySeconds: 1200.5 / LIGHT_SPEED_KM_S, ...patch,
  });
  const reply = (request: ContactListRequest, patch: Record<string, unknown> = {}) => {
    const response: ContactListSuccess = {
      success: true, message: 'ok', playerName: request.playerName, characterId: request.characterId,
      correlationId: request.correlationId, requestIdentity: request.requestIdentity,
      contacts: [row()],
      relationshipCount: 1, total: 1, offset: request.offset ?? 0, limit: 10, hasMore: false,
    };
    for (const listener of [...listeners]) listener({ ...response, ...patch });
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
            expect(event).toBe(CONTACT_LIST_RESPONSE_EVENT);
            listeners.add(callback);
            return () => listeners.delete(callback);
          },
          emit: (_event: string, request: ContactListRequest) => requests.push(request),
        },
      }],
    });
    service = TestBed.inject(ContactService);
  });

  afterEach(() => vi.useRealTimers());

  it('uses a fresh correlation and exact character identity for each page/retry, without join fields', () => {
    const first = vi.fn();
    const second = vi.fn();
    service.listContacts(query, first);
    service.listContacts(query, second);
    expect(requests[0].requestIdentity).toEqual({ operation: 'contact-list', entityType: 'contact', containerId: 'a' });
    expect(requests[0].correlationId).not.toBe(requests[1].correlationId);
    expect(requests[0]).not.toHaveProperty('shipId');
    reply(requests[0]);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    reply(requests[1]);
    expect(second).toHaveBeenCalledOnce();
    expect(listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores absent/stale correlations, wrong identity and unattributed invalid-session messages', () => {
    const callback = vi.fn();
    service.listContacts(query, callback);
    reply(requests[0], { correlationId: undefined });
    reply(requests[0], { correlationId: 'old', success: false, reason: 'invalid-session' });
    reply(requests[0], { requestIdentity: { ...requests[0].requestIdentity, containerId: 'b' } });
    expect(callback).not.toHaveBeenCalled();
    reply(requests[0]);
    expect(callback).toHaveBeenCalledOnce();
  });

  it.each([
    { contacts: undefined },
    { contacts: [] },
    { contacts: [row({ name: ' \t' })] },
    { contacts: [row({ status: 'other' })] },
    { contacts: [{ npcId: 'npc-1', name: 'Elias', status: 'available' }] },
    { contacts: [row({ saved: false })] },
    { contacts: [row({ extra: true })] },
    { contacts: [row({ callReason: null })] },
    { contacts: [row({ callReason: 'busy' })] },
    { contacts: [row({ distanceKm: -1 })] },
    { contacts: [callableRow({ callReason: 'out-of-range' })] },
    { contacts: [callableRow({ status: 'unavailable' })] },
    { contacts: [callableRow({ distanceKm: 599584.917 })] },
    { contacts: [callableRow({ oneWaySeconds: 2.001 })] },
    { contacts: [callableRow({ distanceKm: null, oneWaySeconds: null })] },
    { shipId: 7 },
    { total: undefined },
    { relationshipCount: 0 },
    { limit: 0 },
    { hasMore: true },
    { offset: 10 },
    { characterId: 'b' },
    { playerName: 'other-account' },
    { reason: 'internal-error' },
  ])('reports malformed matched success explicitly: %j', (patch) => {
    const callback = vi.fn();
    service.listContacts(query, callback);
    reply(requests[0], patch);
    expect(callback).toHaveBeenCalledExactlyOnceWith({ success: false, clientError: 'invalid-response' });
    expect(listeners.size).toBe(0);
  });

  it('keeps empty-book and no-match successes distinct and accepts unavailable names', () => {
    const callback = vi.fn();
    service.listContacts(query, callback);
    reply(requests[0], { contacts: [], relationshipCount: 0, total: 0 });
    expect(callback.mock.calls[0][0]).toMatchObject({ success: true, relationshipCount: 0, total: 0 });
    service.listContacts({ ...query, search: 'unmatched' }, callback);
    reply(requests[1], { contacts: [], relationshipCount: 2, total: 0 });
    expect(callback.mock.calls[1][0]).toMatchObject({ success: true, relationshipCount: 2, total: 0 });
    service.listContacts(query, callback);
    const unavailable = row({ npcId: '1', name: 'Latest name', status: 'unavailable', callReason: 'unavailable' });
    reply(requests[2], { contacts: [unavailable] });
    expect(callback.mock.calls[2][0].contacts[0]).toEqual(unavailable);
  });

  it('sends the active ship and accepts callable rows at the inclusive two light-second limit', () => {
    const callback = vi.fn();
    service.listContacts({ ...query, shipId: 'ship-1' }, callback);
    expect(requests[0]).toMatchObject({ characterId: 'a', shipId: 'ship-1' });
    const edge = callableRow({ npcId: 'npc-jax', name: 'Jax', distanceKm: CALL_RANGE_KM, oneWaySeconds: 2 });
    const far = row({
      npcId: 'npc-far', name: 'Far', callReason: 'out-of-range', distanceKm: 700_000, oneWaySeconds: 700_000 / LIGHT_SPEED_KM_S,
    });
    reply(requests[0], { shipId: 'ship-1', contacts: [edge, far], relationshipCount: 2, total: 2 });
    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][0]).toMatchObject({ success: true, contacts: [edge, far] });
  });

  it('accepts a correlated typed invalid-request with omitted character, without interpreting failure zeros', () => {
    const callback = vi.fn();
    service.listContacts(query, callback);
    reply(requests[0], {
      success: false, reason: 'invalid-request', characterId: undefined,
      contacts: [], relationshipCount: 0, total: 0,
    });
    expect(callback.mock.calls[0][0]).toMatchObject({ success: false, reason: 'invalid-request' });
  });

  it('rejects failures with fabricated rows and rejects empty nonterminal pages', () => {
    const callback = vi.fn();
    service.listContacts(query, callback);
    reply(requests[0], { success: false, reason: 'internal-error' });
    expect(callback.mock.calls[0][0]).toHaveProperty('clientError', 'invalid-response');
    service.listContacts(query, callback);
    reply(requests[1], { contacts: [], relationshipCount: 11, total: 11, hasMore: true });
    expect(callback.mock.calls[1][0]).toHaveProperty('clientError', 'invalid-response');
  });

  it('cleans up on timeout/cancel and does not let late A replies complete a new A request', () => {
    const old = vi.fn();
    const cancel = service.listContacts(query, old);
    const oldListener = [...listeners][0];
    cancel();
    const fresh = vi.fn();
    service.listContacts(query, fresh);
    oldListener({ correlationId: requests[0].correlationId, requestIdentity: requests[0].requestIdentity });
    reply(requests[0]);
    expect(old).not.toHaveBeenCalled();
    expect(fresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(CONTACT_LIST_TIMEOUT_MS);
    expect(fresh).toHaveBeenCalledExactlyOnceWith({ success: false, clientError: 'timeout' });
    expect(listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
