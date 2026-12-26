import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockSocketLifecycleService, type MockSocketLifecycleService } from '../../testing';
import { MISSION_ADD_REQUEST_EVENT, MISSION_ADD_RESPONSE_EVENT } from '../model/mission-add';
import { MISSION_LIST_REQUEST_EVENT, MISSION_LIST_RESPONSE_EVENT } from '../model/mission-list';
import { MISSION_UPSERT_REQUEST_EVENT, MISSION_UPSERT_RESPONSE_EVENT } from '../model/mission-upsert.model';
import { MissionService } from './mission.service';
import { FirstCallProgressService } from './first-call-progress.service';
import { SocketLifecycleService } from './socket-lifecycle.service';

type Listener = (payload: any) => void;

class MockSocketService {
  serverUrl = 'http://localhost:3000';
  connected = true;
  connectCalls = 0;
  emittedEvents: Array<{ event: string; data: any }> = [];
  private listeners = new Map<string, Set<Listener>>();

  connect(): void {
    this.connectCalls += 1;
  }

  getIsConnected(): boolean {
    return this.connected;
  }

  emit(eventName: string, data?: any): void {
    this.emittedEvents.push({ event: eventName, data });
  }

  on(eventName: string, callback: Listener): () => void {
    const set = this.listeners.get(eventName) ?? new Set<Listener>();
    set.add(callback);
    this.listeners.set(eventName, set);

    return () => {
      set.delete(callback);
      if (set.size === 0) {
        this.listeners.delete(eventName);
      }
    };
  }

  once(eventName: string, callback: Listener): void {
    const unsubscribe = this.on(eventName, (payload) => {
      unsubscribe();
      callback(payload);
    });
  }

  trigger(eventName: string, payload: any): void {
    const set = this.listeners.get(eventName);
    if (!set) {
      return;
    }

    for (const listener of Array.from(set)) {
      listener(payload);
    }
  }
}

describe('MissionService (Vitest)', () => {
  let socketService: MockSocketService;
  let socketLifecycleService: MockSocketLifecycleService;
  let service: MissionService;
  let progress: FirstCallProgressService;

  beforeEach(() => {
    socketService = new MockSocketService();
    socketLifecycleService = createMockSocketLifecycleService(socketService);
    progress = new FirstCallProgressService();
    service = new MissionService(
      socketService as never, socketLifecycleService as unknown as SocketLifecycleService, progress,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function metadataFor(eventName: string): { correlationId: string; requestIdentity: unknown } {
    const emitted = [...socketService.emittedEvents].reverse().find((entry) => entry.event === eventName);
    if (!emitted?.data?.correlationId || !emitted?.data?.requestIdentity) {
      throw new Error(`Missing correlation metadata for ${eventName}`);
    }

    return {
      correlationId: emitted.data.correlationId,
      requestIdentity: emitted.data.requestIdentity,
    };
  }

  it('should return invalid-request when required fields are missing', async () => {
    const result = await service.ensureMissionExists({
      playerName: ' ',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
    });

    expect(result).toBe('invalid-request');
    expect(socketService.emittedEvents.length).toBe(0);
  });

  it('should return already-exists when mission is already present', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      initialStatus: 'active',
    });
    await Promise.resolve();

    expect(socketService.emittedEvents[0].event).toBe(MISSION_LIST_REQUEST_EVENT);
    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [{ missionId: 'first-target', status: 'active' }],
    });

    const result = await ensurePromise;
    expect(result).toBe('already-exists');
    expect(socketService.emittedEvents.length).toBe(1);
  });

  it('should add mission when missing and return added', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      initialStatus: 'active',
    });
    await Promise.resolve();

    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [],
    });

    expect(socketService.emittedEvents.length).toBe(2);
    expect(socketService.emittedEvents[1].event).toBe(MISSION_ADD_REQUEST_EVENT);
    expect(socketService.emittedEvents[1].data.status).toBe('active');
    expect(socketService.emittedEvents[1].data.correlationId).toEqual(expect.any(String));
    expect(socketService.emittedEvents[1].data.requestIdentity).toEqual(
      expect.objectContaining({
        operation: 'mission-upsert',
        entityType: 'mission',
        containerId: 'char-1',
      }),
    );

    socketService.trigger(MISSION_ADD_RESPONSE_EVENT, {
      success: true,
      message: 'wrong',
      correlationId: 'wrong-correlation-id',
      requestIdentity: socketService.emittedEvents[1].data.requestIdentity,
      playerName: 'Pioneer',
      characterId: 'char-1',
    });
    await Promise.resolve();

    socketService.trigger(MISSION_ADD_RESPONSE_EVENT, {
      success: true,
      message: 'added',
      correlationId: socketService.emittedEvents[1].data.correlationId,
      requestIdentity: socketService.emittedEvents[1].data.requestIdentity,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    const result = await ensurePromise;
    expect(result).toBe('added');
  });

  it('should use AVAILABLE as default status when initialStatus is omitted', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
    });
    await Promise.resolve();

    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [],
    });

    expect(socketService.emittedEvents[1].data.status).toBe('available');
    const addMetadata = metadataFor(MISSION_ADD_REQUEST_EVENT);

    socketService.trigger(MISSION_ADD_RESPONSE_EVENT, {
      success: true,
      message: 'added',
      correlationId: addMetadata.correlationId!,
      requestIdentity: addMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'available' },
    });

    const result = await ensurePromise;
    expect(result).toBe('added');
  });

  it('should return list-failed when mission list request fails', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
    });
    await Promise.resolve();

    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: false,
      message: 'boom',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [],
    });

    const result = await ensurePromise;
    expect(result).toBe('list-failed');
  });

  it('should return add-failed when add mission request fails', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
    });
    await Promise.resolve();

    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [],
    });

    const addMetadata = metadataFor(MISSION_ADD_REQUEST_EVENT);

    socketService.trigger(MISSION_ADD_RESPONSE_EVENT, {
      success: false,
      message: 'boom',
      correlationId: addMetadata.correlationId!,
      requestIdentity: addMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
    });

    const result = await ensurePromise;
    expect(result).toBe('add-failed');
  });

  it('should ignore list responses for other player or character', async () => {
    const ensurePromise = service.ensureMissionExists({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
    });
    await Promise.resolve();

    const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: 'wrong-correlation-id',
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'OtherPlayer',
      characterId: 'char-1',
      missions: [{ missionId: 'first-target', status: 'completed' }],
    });

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: true,
      message: 'ok',
      correlationId: 'wrong-correlation-id-2',
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'other-char',
      missions: [{ missionId: 'first-target', status: 'completed' }],
    });

    expect(socketService.emittedEvents.length).toBe(1);

    socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
      success: false,
      message: 'boom',
      correlationId: listMetadata.correlationId!,
      requestIdentity: listMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      missions: [],
    });

    const result = await ensurePromise;
    expect(result).toBe('list-failed');
  });

  it('should return not-connected when socket never connects', async () => {
    const previousTimeout = (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS;
    (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = 10;
    socketService.connected = false;

    vi.useFakeTimers();
    try {
      const ensurePromise = service.ensureMissionExists({
        playerName: 'Pioneer',
        characterId: 'char-1',
        sessionKey: 'session-1',
        missionId: 'first-target',
      });

      await vi.advanceTimersByTimeAsync(11);
      const result = await ensurePromise;

      expect(result).toBe('not-connected');
      expect(socketService.connectCalls).toBe(1);
      expect(socketService.emittedEvents.length).toBe(0);
    } finally {
      (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = previousTimeout;
    }
  });

  it('should upsert mission status directly through add mission event', async () => {
    const updatePromise = service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      status: 'active',
    });
    await Promise.resolve();

    expect(socketService.emittedEvents.length).toBe(1);
    expect(socketService.emittedEvents[0]).toEqual({
      event: MISSION_UPSERT_REQUEST_EVENT,
      data: expect.objectContaining({
        playerName: 'Pioneer',
        characterId: 'char-1',
        missionId: 'first-target',
        sessionKey: 'session-1',
        status: 'active',
        correlationId: expect.any(String),
        correlationSource: 'mission-service.upsertMissionStatus',
        requestIdentity: expect.objectContaining({
          operation: 'mission-upsert',
          entityType: 'mission',
          containerId: 'char-1',
        }),
      }),
    });

    const requestPayload = socketService.emittedEvents[0].data;

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'wrong',
      correlationId: 'wrong-correlation-id',
      requestIdentity: requestPayload.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });
    await Promise.resolve();

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'updated',
      correlationId: requestPayload.correlationId!,
      requestIdentity: requestPayload.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    const result = await updatePromise;
    expect(result).toBe('updated');
  });

  it('refreshes call eligibility and the objective only after Forge confirms First Target completion', async () => {
    const changed = vi.fn();
    const subscription = progress.changes.subscribe(changed);
    const actor = { playerName: 'Pioneer', characterId: 'char-1' };
    const mission = { missionId: 'first-target', status: 'completed' } as const;
    for (const success of [false, true]) {
      const pending = service.upsertMissionStatus({ ...actor, ...mission, sessionKey: 'session-1' });
      await Promise.resolve();
      expect(progress.contactsRevision()).toBe(0);
      socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
        ...actor, ...metadataFor(MISSION_UPSERT_REQUEST_EVENT), success, message: '', mission,
      });
      await pending;
    }
    expect(changed).toHaveBeenCalledOnce();
    expect(progress.contactsRevision()).toBe(1);
    subscription.unsubscribe();
  });

  it('should reject mission status upsert when required fields are missing', async () => {
    const result = await service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: '',
      status: 'active',
    });

    expect(result).toBe('invalid-request');
    expect(socketService.emittedEvents.length).toBe(0);
  });

  it('should return update-failed when mission status upsert fails', async () => {
    const updatePromise = service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      status: 'active',
    });
    await Promise.resolve();

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: false,
      message: 'nope',
      correlationId: socketService.emittedEvents[0].data.correlationId,
      requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
      playerName: 'Pioneer',
      characterId: 'char-1',
    });

    const result = await updatePromise;
    expect(result).toBe('update-failed');
  });

  it('returns repair-required without refreshing First Target progress when Forge rejects completion', async () => {
    const actor = { playerName: 'Pioneer', characterId: 'char-1' };
    const pending = service.upsertMissionStatus({
      ...actor, sessionKey: 'session-1', missionId: 'first-target', status: 'completed',
    });
    await Promise.resolve();
    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      ...actor, ...metadataFor(MISSION_UPSERT_REQUEST_EVENT), success: false, reason: 'repair-required',
      message: 'Repair the Scavenger Pod before completing First Target',
    });

    expect(await pending).toBe('repair-required');
    expect(progress.contactsRevision()).toBe(0);
  });

  it('should include statusDetail in upsert request when provided', async () => {
    const updatePromise = service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      status: 'active',
      statusDetail: '{"some":"detail"}',
    });
    await Promise.resolve();

    expect(socketService.emittedEvents[0].data.statusDetail).toBe('{"some":"detail"}');
    const upsertMetadata = metadataFor(MISSION_UPSERT_REQUEST_EVENT);

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'updated',
      correlationId: upsertMetadata.correlationId!,
      requestIdentity: upsertMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    await updatePromise;
  });

  it('should ignore upsert responses for other player/character', async () => {
    const updatePromise = service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      status: 'active',
    });
    await Promise.resolve();

    const upsertMetadata = metadataFor(MISSION_UPSERT_REQUEST_EVENT);

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'updated',
      correlationId: 'wrong-correlation-id',
      requestIdentity: upsertMetadata.requestIdentity!,
      playerName: 'OtherPlayer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'updated',
      correlationId: upsertMetadata.correlationId!,
      requestIdentity: upsertMetadata.requestIdentity!,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    const result = await updatePromise;
    expect(result).toBe('updated');
  });

  it('upsertMissionStatus should resolve updated when connect fires before response', async () => {
    socketService.connected = false;

    const updatePromise = service.upsertMissionStatus({
      playerName: 'Pioneer',
      characterId: 'char-1',
      sessionKey: 'session-1',
      missionId: 'first-target',
      status: 'active',
    });

    socketService.trigger('connect', null);
    await Promise.resolve();

    socketService.trigger(MISSION_UPSERT_RESPONSE_EVENT, {
      success: true,
      message: 'updated',
      correlationId: socketService.emittedEvents[0].data.correlationId,
      requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
      playerName: 'Pioneer',
      characterId: 'char-1',
      mission: { missionId: 'first-target', status: 'active' },
    });

    const result = await updatePromise;
    expect(result).toBe('updated');
  });

  describe('listMissions', () => {
    it('returns invalid-request when required fields are blank', async () => {
      const result = await service.listMissions({ playerName: ' ', characterId: 'c-1', sessionKey: 's-1' });
      expect(result.status).toBe('invalid-request');
      expect(result.missions).toEqual([]);
    });

    it('returns loaded when socket connects and response arrives', async () => {
      socketService.connected = false;
      const previousTimeout = (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS;
      (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = 5000;

      try {
        const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });

        socketService.trigger('connect', null);
        await Promise.resolve();

        socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
          success: true,
          message: 'ok',
          correlationId: socketService.emittedEvents[0].data.correlationId,
          requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
          playerName: 'Pioneer',
          characterId: 'c-1',
          missions: [],
        });

        const result = await resultPromise;
        expect(result.status).toBe('loaded');
      } finally {
        (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = previousTimeout;
      }
    });

    it('returns loaded missions on success', async () => {
      const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });
      await Promise.resolve();

      expect(socketService.emittedEvents[0].data.correlationId).toEqual(expect.any(String));
      expect(socketService.emittedEvents[0].data.requestIdentity).toEqual(
        expect.objectContaining({
          operation: 'mission-list',
          entityType: 'mission',
          containerId: 'c-1',
        }),
      );

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'wrong',
        correlationId: 'wrong-correlation-id',
        requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: [{ missionId: 'first-target', status: 'active' }],
      });
      await Promise.resolve();

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: socketService.emittedEvents[0].data.correlationId,
        requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: [{ missionId: 'first-target', status: 'active' }],
      });

      const result = await resultPromise;
      expect(result.status).toBe('loaded');
      expect(result.missions.length).toBe(1);
    });

    it('returns list-failed on error response', async () => {
      const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });
      await Promise.resolve();

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: false,
        message: 'boom',
        correlationId: socketService.emittedEvents[0].data.correlationId,
        requestIdentity: socketService.emittedEvents[0].data.requestIdentity,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: [],
      });

      const result = await resultPromise;
      expect(result.status).toBe('list-failed');
    });

    it('ignores list responses for other player or character', async () => {
      const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });
      await Promise.resolve();

      const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: 'wrong-correlation-id',
        requestIdentity: listMetadata.requestIdentity!,
        playerName: 'OtherPlayer',
        characterId: 'c-1',
        missions: [],
      });

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: 'wrong-correlation-id-2',
        requestIdentity: listMetadata.requestIdentity!,
        playerName: 'Pioneer',
        characterId: 'other-char',
        missions: [],
      });

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: listMetadata.correlationId!,
        requestIdentity: listMetadata.requestIdentity!,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: [{ missionId: 'first-target', status: 'available' }],
      });

      const result = await resultPromise;
      expect(result.status).toBe('loaded');
    });

    it('includes statuses filter in request when provided', async () => {
      const resultPromise = service.listMissions({
        playerName: 'Pioneer',
        characterId: 'c-1',
        sessionKey: 's-1',
        statuses: ['active', 'completed'],
      });
      await Promise.resolve();

      expect(socketService.emittedEvents[0].data.statuses).toEqual(['active', 'completed']);

      const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: listMetadata.correlationId!,
        requestIdentity: listMetadata.requestIdentity!,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: [],
      });

      await resultPromise;
    });

    it('handles null missions in success response', async () => {
      const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });
      await Promise.resolve();

      const listMetadata = metadataFor(MISSION_LIST_REQUEST_EVENT);

      socketService.trigger(MISSION_LIST_RESPONSE_EVENT, {
        success: true,
        message: 'ok',
        correlationId: listMetadata.correlationId!,
        requestIdentity: listMetadata.requestIdentity!,
        playerName: 'Pioneer',
        characterId: 'c-1',
        missions: null,
      });

      const result = await resultPromise;
      expect(result.status).toBe('loaded');
      expect(result.missions).toEqual([]);
    });

    it('returns timeout when list response never arrives', async () => {
      const previousTimeout = (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS;
      (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = 10;
      vi.useFakeTimers();

      try {
        const resultPromise = service.listMissions({ playerName: 'Pioneer', characterId: 'c-1', sessionKey: 's-1' });
        await vi.advanceTimersByTimeAsync(11);
        const result = await resultPromise;
        expect(result.status).toBe('timeout');
      } finally {
        (MissionService as unknown as { RESPONSE_TIMEOUT_MS: number }).RESPONSE_TIMEOUT_MS = previousTimeout;
      }
    });
  });
});
