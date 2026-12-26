import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SOLAR_SYSTEM_ID } from '../../model/celestial-body-upsert';
import { DEFAULT_CLUSTER_SPREAD_KM } from '../../model/math/celestial-body-location';
import { ShipExteriorBootstrapController } from './ship-exterior-bootstrap-controller';

function singlePage(celestialBodies: unknown[]) {
  return { success: true, celestialBodies, total: celestialBodies.length, offset: 0, limit: 500, hasMore: false };
}

/** Serves `pages` in order and records each requested offset. */
function pagedResponder(pages: Record<string, unknown>[], unsubscribe: () => void) {
  const offsets: number[] = [];
  let index = 0;
  const impl = (request: any, callback: (response: any) => void) => {
    offsets.push(request.offset);
    const page = pages[index++];
    if (page) {
      callback(page);
    }
    return unsubscribe;
  };
  return { impl, offsets };
}

function makeControllerHarness(overrides?: {
  playerName?: string;
  characterId?: string | null;
  sessionKey?: string | null;
  launchSeedHint?: number | null;
  preferredShipId?: string | null;
  activeShip?: unknown;
  detectionRangeKm?: number;
}) {
  const emitColdBootAsteroidSeedIntent = vi.fn();
  const updateTargetingCapabilityFromShipList = vi.fn();
  const emitLocalCelestialBodies = vi.fn();

  const unsubscribeShipListResponse = vi.fn();
  const unsubscribeCelestialBodyListResponse = vi.fn();

  const socketService = {
    listShipsByOwner: vi.fn().mockReturnValue(unsubscribeShipListResponse),
    listCelestialBodies: vi.fn().mockReturnValue(unsubscribeCelestialBodyListResponse),
  } as any;

  const activeShip =
    overrides?.activeShip === undefined
      ? { id: 'ship-1', spatial: { solarSystemId: 'sol', positionKm: { x: 100, y: 0, z: 0 } } }
      : overrides.activeShip;

  const deps = {
    missionId: 'first-target',
    sessionService: {
      getSessionKey: () => (overrides?.sessionKey === undefined ? 'session-key' : overrides.sessionKey),
      activeShip: () => activeShip,
    } as any,
    socketService,
    getPlayerName: () => (overrides?.playerName === undefined ? 'Pioneer' : overrides.playerName),
    getCharacterId: () => (overrides?.characterId === undefined ? 'char-1' : overrides.characterId),
    getPreferredShipId: () => (overrides?.preferredShipId === undefined ? null : overrides.preferredShipId),
    getLaunchSeedHint: () => (overrides?.launchSeedHint === undefined ? 17 : overrides.launchSeedHint),
    updateTargetingCapabilityFromShipList,
    emitColdBootAsteroidSeedIntent,
    getDetectionRangeKm: () => overrides?.detectionRangeKm ?? 100,
    emitLocalCelestialBodies,
  } as any;

  const controller = new ShipExteriorBootstrapController(deps);

  return {
    controller,
    deps,
    socketService,
    emitColdBootAsteroidSeedIntent,
    updateTargetingCapabilityFromShipList,
    emitLocalCelestialBodies,
    unsubscribeShipListResponse,
    unsubscribeCelestialBodyListResponse,
  };
}

describe('ShipExteriorBootstrapController', () => {
  it('uses fallback samples for in-progress mission when identity/session context is missing', () => {
    const harness = makeControllerHarness({ playerName: '  ', characterId: null, sessionKey: null });

    harness.controller.seedAsteroidsForInProgressMission();

    expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }));
    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
    expect(harness.socketService.listShipsByOwner).not.toHaveBeenCalled();
  });

  it('falls back when in-progress mission ship list has no usable center', () => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships: [{ id: 'starter-1', spatial: null }] });
        return harness.unsubscribeShipListResponse;
      },
    );
    harness.controller.seedAsteroidsForInProgressMission();
    expect(harness.updateTargetingCapabilityFromShipList).toHaveBeenCalled();
    expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }));
    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
    expect(harness.socketService.listCelestialBodies).not.toHaveBeenCalled();
  });

  it('hydrates resumed samples from celestial bodies for in-progress mission', () => {
    const harness = makeControllerHarness({ launchSeedHint: 42 });
    const center = { x: 10, y: 20, z: 30 };
    const existingBodies = [
      { id: 'cb-1', state: 'active', spatial: { positionKm: center } },
      { id: 'cb-2', state: 'destroyed' },
    ];
    const sharedBody = { id: 'cb-shared', state: 'active', spatial: { positionKm: center } };

    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships: [{ id: 'starter-1', spatial: { positionKm: center } }] });
        return harness.unsubscribeShipListResponse;
      },
    );
    harness.socketService.listCelestialBodies.mockImplementation((request: any, callback: (response: any) => void) => {
      expect(request.solarSystemId).toBe(DEFAULT_SOLAR_SYSTEM_ID);
      expect(request.positionKm).toEqual(center);
      if (request.missionId) {
        expect(request.distanceKm).toBe(DEFAULT_CLUSTER_SPREAD_KM * 2);
        expect(request.missionId).toBe('first-target');
        expect(request.createdByCharacterId).toBe('char-1');
        callback(singlePage(existingBodies));
      } else {
        expect(request.distanceKm).toBe(100);
        expect(request.createdByCharacterId).toBeUndefined();
        callback(singlePage([sharedBody, existingBodies[0]]));
      }
      return harness.unsubscribeCelestialBodyListResponse;
    });

    harness.controller.seedAsteroidsForInProgressMission();

    expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(expect.objectContaining({
      status: 'loaded',
      center,
      bodies: [sharedBody, existingBodies[0]],
    }));
    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
  });

  it('uses fallback samples when starter-ship list request fails', () => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: false, message: 'ship-list failed' });
        return harness.unsubscribeShipListResponse;
      },
    );

    harness.controller.seedAsteroidsAroundStarterShip();

    expect(harness.emitColdBootAsteroidSeedIntent).toHaveBeenCalledWith({ kind: 'fallback' });
  });

  it('seeds new samples around starter ship center when ship lookup succeeds', () => {
    const harness = makeControllerHarness({ launchSeedHint: 99 });
    const center = { x: 400, y: 500, z: 600 };
    const ships = [{ id: 'starter-ship', spatial: { positionKm: center } }];

    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships });
        return harness.unsubscribeShipListResponse;
      },
    );

    harness.controller.seedAsteroidsAroundStarterShip();

    expect(harness.updateTargetingCapabilityFromShipList).toHaveBeenCalledWith(ships);
    expect(harness.emitColdBootAsteroidSeedIntent).toHaveBeenCalledWith({
      kind: 'starter-ship',
      actor: {
        playerName: 'Pioneer',
        characterId: 'char-1',
        sessionKey: 'session-key',
      },
      context: expect.objectContaining({
        playerName: 'Pioneer',
        characterId: 'char-1',
        center,
        launchSeedHint: 99,
      }),
    });
  });

  it('walks every page before seeding so bodies on later pages are not reseeded', () => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships: [{ id: 'starter-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }] });
        return harness.unsubscribeShipListResponse;
      },
    );
    const responder = pagedResponder(
      [
        { success: true, celestialBodies: [{ id: 'cb-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }], total: 2, offset: 0, limit: 1, hasMore: true },
        { success: true, celestialBodies: [{ id: 'cb-2', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }], total: 2, offset: 1, limit: 1, hasMore: false },
        singlePage([]),
      ],
      harness.unsubscribeCelestialBodyListResponse,
    );
    harness.socketService.listCelestialBodies.mockImplementation(responder.impl);

    harness.controller.seedAsteroidsForInProgressMission();

    expect(responder.offsets).toEqual([0, 1, 0]);
    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
    expect(harness.emitLocalCelestialBodies.mock.calls[0][0].bodies).toEqual([
      { id: 'cb-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } },
      { id: 'cb-2', spatial: { positionKm: { x: 1, y: 2, z: 3 } } },
    ]);
  });

  it.each([
    ['the first page fails', [{ success: false, message: 'boom' }]],
    [
      'a later page fails',
      [
        { success: true, celestialBodies: [{ id: 'cb-1' }], total: 2, offset: 0, limit: 1, hasMore: true },
        { success: false, message: 'boom' },
      ],
    ],
  ])('skips resume seeding (fail closed) when %s', (_label, pages) => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships: [{ id: 'starter-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }] });
        return harness.unsubscribeShipListResponse;
      },
    );
    harness.socketService.listCelestialBodies.mockImplementation(
      pagedResponder(pages, harness.unsubscribeCelestialBodyListResponse).impl,
    );

    harness.controller.seedAsteroidsForInProgressMission();

    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
    expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }));
  });

  it('unsubscribes ship and celestial-body listeners on dispose', () => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation(
      (_request: unknown, callback: (response: any) => void) => {
        callback({ success: true, ships: [{ id: 'starter-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }] });
        return harness.unsubscribeShipListResponse;
      },
    );
    harness.socketService.listCelestialBodies.mockImplementation(
      (_request: unknown, _callback: (response: any) => void) => harness.unsubscribeCelestialBodyListResponse,
    );

    harness.controller.seedAsteroidsForInProgressMission();
    harness.controller.dispose();

    expect(harness.unsubscribeShipListResponse).toHaveBeenCalled();
    expect(harness.unsubscribeCelestialBodyListResponse).toHaveBeenCalled();
  });

  it('ignores a field response after switching ships even if no replacement load starts', () => {
    const harness = makeControllerHarness();
    let shipId = 'ship-1';
    harness.deps.getPreferredShipId = () => shipId;
    let respond: ((response: any) => void) | undefined;
    harness.socketService.listShipsByOwner.mockImplementation((_request: unknown, callback: (response: any) => void) => {
      respond = callback;
      return harness.unsubscribeShipListResponse;
    });
    harness.controller.seedAsteroidsForInProgressMission();
    shipId = 'ship-2';
    respond?.({ success: true, ships: [{ id: 'ship-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }] });
    expect(harness.socketService.listCelestialBodies).not.toHaveBeenCalled();
    expect(harness.emitLocalCelestialBodies).not.toHaveBeenCalled();
  });

  it.each([
    ['shared sweep failure', singlePage([]), { success: false, message: 'unavailable' }],
    ['invalid server position', singlePage([{ id: 'bad', state: 'active' }]), singlePage([])],
  ])('does not fabricate a field after %s', (_label, firstPage, sharedPage) => {
    const harness = makeControllerHarness();
    harness.socketService.listShipsByOwner.mockImplementation((_request: unknown, callback: (response: any) => void) => {
      callback({ success: true, ships: [{ id: 'ship-1', spatial: { positionKm: { x: 1, y: 2, z: 3 } } }] });
      return harness.unsubscribeShipListResponse;
    });
    harness.socketService.listCelestialBodies.mockImplementation(
      pagedResponder([firstPage, sharedPage], harness.unsubscribeCelestialBodyListResponse).impl,
    );
    harness.controller.seedAsteroidsForInProgressMission();
    expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'unavailable', bodies: [] }),
    );
    expect(harness.emitColdBootAsteroidSeedIntent).not.toHaveBeenCalled();
  });

  describe('loadLocalCelestialBodies', () => {
    it('does not request local or Cold Boot sweeps when no working scanner is onboard', () => {
      const harness = makeControllerHarness({ detectionRangeKm: 0 });
      harness.controller.loadLocalCelestialBodies();
      harness.controller.seedAsteroidsForInProgressMission();
      expect(harness.socketService.listCelestialBodies).not.toHaveBeenCalled();
      expect(harness.emitLocalCelestialBodies).toHaveBeenCalledTimes(2);
      expect(harness.emitLocalCelestialBodies).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'unavailable', bodies: [], detectionRangeKm: 0 }),
      );
    });

    it('queries without mission or owner filters using the sensor detection range', () => {
      const harness = makeControllerHarness({ detectionRangeKm: 750 });

      harness.controller.loadLocalCelestialBodies();

      const request = harness.socketService.listCelestialBodies.mock.calls[0][0];
      expect(request.distanceKm).toBe(750);
      expect(request.positionKm).toEqual({ x: 100, y: 0, z: 0 });
      expect(request).not.toHaveProperty('missionId');
      expect(request).not.toHaveProperty('createdByCharacterId');
    });

    // Two sweeps in flight each attach their own correlated listener, and every listener
    // drops the other's response as unmatched - which surfaced a contract variance warning
    // when bootstrap and the active-ship effect both fired during a join.
    it('coalesces an identical sweep that is still in flight', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(() => harness.unsubscribeCelestialBodyListResponse);

      harness.controller.loadLocalCelestialBodies();
      harness.controller.loadLocalCelestialBodies();

      expect(harness.socketService.listCelestialBodies).toHaveBeenCalledTimes(1);
    });

    it('leaves the in-flight listener subscribed when a duplicate sweep is coalesced', () => {
      const harness = makeControllerHarness();
      let deliverResponse: ((response: any) => void) | undefined;
      harness.socketService.listCelestialBodies.mockImplementation(
        (_request: unknown, callback: (response: any) => void) => {
          deliverResponse = callback;
          return harness.unsubscribeCelestialBodyListResponse;
        },
      );

      harness.controller.loadLocalCelestialBodies();
      harness.controller.loadLocalCelestialBodies();

      expect(harness.unsubscribeCelestialBodyListResponse).not.toHaveBeenCalled();

      deliverResponse?.(singlePage([{ id: 'a', state: 'unscanned' }]));

      expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(expect.objectContaining({ status: 'loaded' }));
    });

    it('allows a new sweep once the in-flight request has resolved', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(
        (_request: unknown, callback: (response: any) => void) => {
          callback(singlePage([]));
          return harness.unsubscribeCelestialBodyListResponse;
        },
      );

      harness.controller.loadLocalCelestialBodies();
      harness.controller.loadLocalCelestialBodies();

      expect(harness.socketService.listCelestialBodies).toHaveBeenCalledTimes(2);
    });

    it('issues a fresh sweep when the ship position changes', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(() => harness.unsubscribeCelestialBodyListResponse);

      harness.controller.loadLocalCelestialBodies();
      harness.controller.loadLocalCelestialBodies({ x: 900, y: 0, z: 0 });

      expect(harness.socketService.listCelestialBodies).toHaveBeenCalledTimes(2);
    });

    it('reports loaded contacts and filters destroyed bodies', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(
        (_request: unknown, callback: (response: any) => void) => {
          callback(
            singlePage([
              { id: 'a', state: 'unscanned' },
              { id: 'b', state: 'destroyed' },
            ]),
          );
          return harness.unsubscribeCelestialBodyListResponse;
        },
      );

      harness.controller.loadLocalCelestialBodies();

      const result = harness.emitLocalCelestialBodies.mock.calls[0][0];
      expect(result.status).toBe('loaded');
      expect(result.bodies.map((body: any) => body.id)).toEqual(['a']);
    });

    it('reports an empty sweep without fabricating contacts', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(
        (_request: unknown, callback: (response: any) => void) => {
          callback(singlePage([]));
          return harness.unsubscribeCelestialBodyListResponse;
        },
      );

      harness.controller.loadLocalCelestialBodies();

      expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'empty', bodies: [] }),
      );
    });

    it('reports unavailable when the ship has no known position', () => {
      const harness = makeControllerHarness({ activeShip: null });

      harness.controller.loadLocalCelestialBodies();

      expect(harness.socketService.listCelestialBodies).not.toHaveBeenCalled();
      expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'unavailable', bodies: [] }),
      );
    });

    it('renders the bodies already loaded when a later sweep page fails', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(
        pagedResponder(
          [
            {
              success: true,
              celestialBodies: [{ id: 'a', state: 'unscanned' }],
              total: 2,
              offset: 0,
              limit: 1,
              hasMore: true,
            },
            { success: false, message: 'boom' },
          ],
          harness.unsubscribeCelestialBodyListResponse,
        ).impl,
      );

      harness.controller.loadLocalCelestialBodies();

      const result = harness.emitLocalCelestialBodies.mock.calls[0][0];
      expect(result.status).toBe('loaded');
      expect(result.bodies.map((body: any) => body.id)).toEqual(['a']);
    });

    it('reports unavailable when the backend sweep fails', () => {
      const harness = makeControllerHarness();
      harness.socketService.listCelestialBodies.mockImplementation(
        (_request: unknown, callback: (response: any) => void) => {
          callback({ success: false, message: 'boom' });
          return harness.unsubscribeCelestialBodyListResponse;
        },
      );

      harness.controller.loadLocalCelestialBodies();

      expect(harness.emitLocalCelestialBodies).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'unavailable', bodies: [] }),
      );
    });
  });
});
