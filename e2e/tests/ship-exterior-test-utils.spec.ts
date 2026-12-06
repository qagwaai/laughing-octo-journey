import { expect, test } from '@playwright/test';
import type { ShipExteriorBareSceneTestApi } from '../../src/app/scene/ship-exterior/ship-exterior-bare-scene-test-api';
import { firstTargetCelestialBodies } from '../fixtures/first-target-full-mission-flow-scenario';
import {
  registerMissionCharacterList,
  registerMissionGameJoin,
  registerMissionList,
  registerMissionShipListByOwner,
} from '../fixtures/mission-session-helpers';
import { SocketIOMock } from '../fixtures/socket-mock';
import { loginViaUI, TEST_PLAYER } from '../helpers/auth-helper';
import { GameShellPage } from '../page-objects/game-shell.page';

declare global {
  interface Window {
    __shipExteriorBareSceneTestUtils?: ShipExteriorBareSceneTestApi;
  }
}

const FIRST_TARGET_MISSION_ID = 'first-target';
const TEST_CHARACTER_ID = 'char-ship-exterior';
const AUTHORITATIVE_DEBRIS_ID = 'debris-tractor-beam-1';

function baseDroneInventoryItem() {
  return {
    id: 'item-drone-1',
    itemType: 'expendable-dart-drone',
    displayName: 'Expendable Dart Drone',
    launchable: true,
    state: 'contained',
    damageStatus: 'intact',
    container: { containerType: 'ship' as const, containerId: 'ship-1' },
    owningPlayerId: TEST_PLAYER,
    owningCharacterId: TEST_CHARACTER_ID,
    kinematics: null,
    destroyedAt: null,
    destroyedReason: null,
    discoveredAt: null,
    discoveredByCharacterId: null,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  };
}

function sensorArrayInventoryItem() {
  return {
    id: 'item-sensor-20',
    itemType: 'sensor-array',
    displayName: 'Sensor Array T20',
    launchable: false,
    tier: 20,
    state: 'contained',
    damageStatus: 'intact',
    container: { containerType: 'ship' as const, containerId: 'ship-1' },
    owningPlayerId: TEST_PLAYER,
    owningCharacterId: TEST_CHARACTER_ID,
    kinematics: null,
    destroyedAt: null,
    destroyedReason: null,
    discoveredAt: null,
    discoveredByCharacterId: null,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  };
}

function registerShipExteriorSessionHandlers(
  mock: SocketIOMock,
  options: {
    missionStatus: 'active' | 'available';
    includeSensorArray?: boolean;
    includeLaunchItemHandler?: boolean;
    includeShipStatus?: boolean;
    onMissionUpsert?: (request: { status?: string }) => void;
  },
): void {
  const {
    missionStatus,
    includeSensorArray = false,
    includeLaunchItemHandler = false,
    includeShipStatus = true,
    onMissionUpsert,
  } = options;

  const inventory = [baseDroneInventoryItem(), ...(includeSensorArray ? [sensorArrayInventoryItem()] : [])];
  const celestialBodies = firstTargetCelestialBodies(TEST_CHARACTER_ID);
  const destroyedBodyIds = new Set<string>();
  const ship = {
    id: 'ship-1',
    name: 'Starter Pod',
    model: 'Scavenger Pod',
    ...(includeShipStatus ? { status: 'Damaged' } : {}),
    inventory,
    spatial: {
      solarSystemId: 'sol',
      frame: 'barycentric',
      positionKm: { x: 1_000_000, y: 0, z: 0 },
      epochMs: Date.now(),
    },
    motion: {
      velocityKmPerSec: { x: 0, y: 0, z: 0 },
    },
    observability: {
      visibility: 'visible',
      scanState: 'scanned',
    },
  };

  registerMissionCharacterList(mock, [
    {
      id: TEST_CHARACTER_ID,
      characterName: 'Scout Alpha',
      level: 2,
      missions: [{ missionId: FIRST_TARGET_MISSION_ID, status: missionStatus }],
    },
  ]);
  registerMissionGameJoin(mock);
  registerMissionList(mock, {
    characterId: TEST_CHARACTER_ID,
    missions: [{ missionId: FIRST_TARGET_MISSION_ID, status: missionStatus }],
  });
  registerMissionShipListByOwner(mock, {
    characterId: TEST_CHARACTER_ID,
    ships: [ship],
  });

  mock.on('celestial-body-list-request', () => ({
    event: 'celestial-body-list-response',
    data: {
      success: true,
      message: '',
      playerName: TEST_PLAYER,
      solarSystemId: 'sol',
      positionKm: { x: 1_000_000, y: 0, z: 0 },
      distanceKm: 900_000,
      celestialBodies: celestialBodies.filter((body) => !destroyedBodyIds.has(body.id)),
    },
  }));

  mock.on('celestial-body-upsert-request', (request) => {
    const payload = request as {
      celestialBody?: {
        id?: string;
        sourceScanId?: string;
        catalogId?: string;
        createdByCharacterId?: string;
        createdAt?: string;
        updatedAt?: string;
        spatial?: unknown;
        motion?: unknown;
        physical?: unknown;
        composition?: unknown;
        observability?: unknown;
        state?: 'active' | 'destroyed';
      };
    };
    const celestialBody = payload.celestialBody ?? {};
    return {
      event: 'celestial-body-upsert-response',
      data: {
        success: true,
        message: '',
        celestialBody: {
          id: celestialBody.id ?? `cb-${celestialBody.sourceScanId ?? 'generated'}`,
          sourceScanId: celestialBody.sourceScanId ?? 'generated',
          catalogId: celestialBody.catalogId ?? `catalog-${Date.now()}`,
          createdByCharacterId: celestialBody.createdByCharacterId ?? TEST_CHARACTER_ID,
          createdAt: celestialBody.createdAt ?? '2026-05-01T00:00:00.000Z',
          updatedAt: celestialBody.updatedAt ?? '2026-05-01T00:00:00.000Z',
          spatial: celestialBody.spatial,
          motion: celestialBody.motion,
          physical: celestialBody.physical,
          composition: celestialBody.composition,
          observability: celestialBody.observability ?? { visibility: 'visible', scanState: 'unscanned' },
          state: celestialBody.state ?? 'active',
        },
      },
    };
  });

  if (includeLaunchItemHandler) {
    mock.on('launch-item-request', (request) => {
      const payload = request as {
        shipId?: string;
        targetCelestialBodyId?: string;
        hotkey?: 1 | 2 | 3 | 4 | 5;
        itemId?: string;
        itemType?: string;
      };
      if (payload.targetCelestialBodyId) {
        destroyedBodyIds.add(payload.targetCelestialBodyId);
      }
      return {
        event: 'launch-item-response',
        data: {
          success: true,
          message: 'Target destroyed',
          playerName: TEST_PLAYER,
          characterId: TEST_CHARACTER_ID,
          shipId: payload.shipId ?? 'ship-1',
          targetCelestialBodyId: payload.targetCelestialBodyId ?? 'cb-generated',
          hotkey: payload.hotkey ?? 1,
          itemId: payload.itemId ?? 'item-drone-1',
          itemType: payload.itemType ?? 'expendable-dart-drone',
          resolution: {
            outcome: 'target-destroyed',
            targetDestroyed: true,
            yieldedMaterials: [],
            yieldedItems: [],
            launchSeed: 42,
          },
        },
      };
    });
  }

  mock.on('mission-upsert-request', (request) => {
    onMissionUpsert?.(request as { status?: string });
    return {
      event: 'mission-upsert-response',
      data: {
        success: true,
        message: '',
        playerName: TEST_PLAYER,
        characterId: TEST_CHARACTER_ID,
      },
    };
  });

  mock.on('item-list-by-location', () => ({
    event: 'item-list-by-location-response',
    data: {
      success: true,
      message: '',
      items: [
        {
          id: AUTHORITATIVE_DEBRIS_ID,
          itemType: 'ship-tractor-beam',
          displayName: 'Tractor Beam',
          launchable: false,
          state: 'deployed',
          damageStatus: 'intact',
          container: null,
          owningPlayerId: TEST_PLAYER,
          owningCharacterId: TEST_CHARACTER_ID,
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: { x: 1_000_005, y: 0, z: 5 },
            epochMs: Date.now(),
          },
          motion: null,
          destroyedAt: null,
          destroyedReason: null,
          discoveredAt: null,
          discoveredByCharacterId: null,
          createdAt: '2026-05-01T00:00:00.000Z',
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
      ],
    },
  }));
}

test.describe('Ship Exterior Test Utilities', () => {
  test('cancels right-hold targeting when asteroid hover exits before lock completes', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');

    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: {
                  legacy?: { getAsteroidSamples?: () => Array<{ id: string }> };
                };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            return api?.getAsteroidSamples?.()[0]?.id ?? null;
          }),
        { timeout: 15_000 },
      )
      .toBeTruthy();

    const started = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: {
              getAsteroidSamples: () => Array<{ id: string }>;
              beginAsteroidTargetHold: (id: string) => boolean;
            };
          };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      const firstId = api?.getAsteroidSamples()?.[0]?.id;
      if (!firstId || !api) {
        return false;
      }
      return api.beginAsteroidTargetHold(firstId);
    });

    expect(started).toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: { getTargetHoldCandidateId: () => string | null };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return api?.getTargetHoldCandidateId?.() ?? null;
        }),
      )
      .toBeTruthy();

    await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: {
              getAsteroidSamples: () => Array<{ id: string }>;
              unhoverAsteroid: (id: string) => boolean;
            };
          };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      const firstId = api?.getAsteroidSamples()?.[0]?.id;
      if (api && firstId) {
        api.unhoverAsteroid(firstId);
      }
    });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getTargetHoldCandidateId: () => string | null;
                  getTargetedAsteroidId: () => string | null;
                };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return {
            holdCandidate: api?.getTargetHoldCandidateId?.() ?? null,
            targeted: api?.getTargetedAsteroidId?.() ?? null,
          };
        }),
      )
      .toEqual({ holdCandidate: null, targeted: null });

    const stabilityWindowStart = Date.now();

    await expect
      .poll(async () => {
        const state = await page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getTargetHoldCandidateId: () => string | null;
                  getTargetedAsteroidId: () => string | null;
                };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return {
            holdCandidate: api?.getTargetHoldCandidateId?.() ?? null,
            targeted: api?.getTargetedAsteroidId?.() ?? null,
          };
        });

        const elapsedMs = Date.now() - stabilityWindowStart;
        return elapsedMs >= 2600 && state.holdCandidate === null && state.targeted === null;
      })
      .toBe(true);
  });

  test('scan completion reveals details without setting target lock, while hold-to-lock still works', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');

    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    const sampleId = await page.evaluate(() => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      const samples = api?.getAsteroidSamples?.() ?? [];
      const ironSample = samples.find(
        (candidate) => (candidate as { revealedMaterial?: { material?: string } }).revealedMaterial?.material === 'Iron',
      );
      return ironSample?.id ?? null;
    });

    test.skip(sampleId === null, 'Cold-boot route may legitimately have no asteroid samples yet.');

    const scanStateAfterCompletion = await page.evaluate((id) => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;

      if (!api || !id) {
        return null;
      }

      api.forceCompleteIronScan(id);
      const sample = api.getAsteroidSamples().find((candidate) => candidate.id === id);
      const holdStarted = api.beginAsteroidTargetHold(id);
      const holdCandidate = api.getTargetHoldCandidateId();
      const targeted = api.getTargetedAsteroidId();

      return {
        scanned: sample?.scanned ?? false,
        scanProgress: sample?.scanProgress ?? 0,
        targeted,
        holdCandidate,
        holdStarted,
      };
    }, sampleId);

    expect(scanStateAfterCompletion).not.toBeNull();
    expect(scanStateAfterCompletion?.scanned).toBe(true);
    expect(scanStateAfterCompletion?.scanProgress).toBe(100);
    expect(scanStateAfterCompletion?.targeted).toBeNull();
    expect(scanStateAfterCompletion?.holdCandidate).toBe(sampleId);
    expect(scanStateAfterCompletion?.holdStarted).toBe(true);
  });

  test('ship scan utility exposes jaxs ship and completes scan without changing asteroid target lock state', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = window.__shipExteriorBareSceneTestUtils?.legacy;
            return api?.getScannableShipSamples?.().length ?? 0;
          }),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);

    const initialState = await page.evaluate(() => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      const jaxsShip = api?.getScannableShipSamples().find((sample) => sample.id === 'jaxs-ship') ?? null;
      return {
        jaxsShip,
        targetedAsteroidId: api?.getTargetedAsteroidId() ?? null,
        targetHoldCandidateId: api?.getTargetHoldCandidateId() ?? null,
      };
    });

    expect(initialState.jaxsShip).toMatchObject({
      id: 'jaxs-ship',
      scanned: false,
      scanProgress: 0,
    });
    expect(initialState.targetedAsteroidId).toBeNull();
    expect(initialState.targetHoldCandidateId).toBeNull();

    const completionResult = await page.evaluate(() => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      return api?.forceCompleteShipScan('jaxs-ship') ?? false;
    });

    expect(completionResult).toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = window.__shipExteriorBareSceneTestUtils?.legacy;
          const jaxsShip = api?.getScannableShipSamples().find((sample) => sample.id === 'jaxs-ship') ?? null;
          return {
            scanned: jaxsShip?.scanned ?? false,
            scanProgress: jaxsShip?.scanProgress ?? 0,
            targetedAsteroidId: api?.getTargetedAsteroidId() ?? null,
            targetHoldCandidateId: api?.getTargetHoldCandidateId() ?? null,
          };
        }),
      )
      .toEqual({
        scanned: true,
        scanProgress: 100,
        targetedAsteroidId: null,
        targetHoldCandidateId: null,
      });
  });

  test('debris scan utility completes scan without changing asteroid target lock state', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = window.__shipExteriorBareSceneTestUtils?.legacy;
            return api?.getScannableDebrisSamples?.().map((sample) => sample.id) ?? [];
          }),
        { timeout: 15_000 },
      )
      .toContain(AUTHORITATIVE_DEBRIS_ID);

    const initialDebrisState = await page.evaluate((authoritativeDebrisId) => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      const sample =
        api?.getScannableDebrisSamples?.().find((candidate) => candidate.id === authoritativeDebrisId) ?? null;
      return {
        sample,
        targetedAsteroidId: api?.getTargetedAsteroidId() ?? null,
        targetHoldCandidateId: api?.getTargetHoldCandidateId() ?? null,
      };
    }, AUTHORITATIVE_DEBRIS_ID);

    expect(initialDebrisState.sample).toMatchObject({
      id: AUTHORITATIVE_DEBRIS_ID,
      scanned: false,
      scanProgress: 0,
    });
    expect(initialDebrisState.targetedAsteroidId).toBeNull();
    expect(initialDebrisState.targetHoldCandidateId).toBeNull();

    const completionResult = await page.evaluate((sampleId) => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      return api?.forceCompleteDebrisScan(sampleId ?? undefined) ?? false;
    }, AUTHORITATIVE_DEBRIS_ID);

    expect(completionResult).toBe(true);

    await expect
      .poll(async () =>
        page.evaluate((sampleId) => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: {
                getScannableDebrisSamples: () => Array<{ id: string; scanned: boolean; scanProgress: number }>;
                getTargetedAsteroidId: () => string | null;
                getTargetHoldCandidateId: () => string | null;
              } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const sample = api?.getScannableDebrisSamples().find((candidate) => candidate.id === sampleId) ?? null;
          return {
            scanned: sample?.scanned ?? false,
            scanProgress: sample?.scanProgress ?? 0,
            targetedAsteroidId: api?.getTargetedAsteroidId() ?? null,
            targetHoldCandidateId: api?.getTargetHoldCandidateId() ?? null,
          };
        }, AUTHORITATIVE_DEBRIS_ID),
      )
      .toEqual({
        scanned: true,
        scanProgress: 100,
        targetedAsteroidId: null,
        targetHoldCandidateId: null,
      });
  });

  test('supports deterministic mission progression without real 3D pointer raycast', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
    });

    await loginViaUI(page, mock);

    await page.evaluate(
      ({ missionId, playerName, characterId, shipId }) => {
        window.localStorage.removeItem(
          `ship-exterior-mission-state::${missionId}::${playerName}::${characterId}::${shipId}`,
        );
        window.localStorage.removeItem(`ship-exterior-mission-state::${missionId}::${playerName}::${characterId}`);
      },
      {
        missionId: FIRST_TARGET_MISSION_ID,
        playerName: TEST_PLAYER,
        characterId: TEST_CHARACTER_ID,
        shipId: 'ship-1',
      },
    );

    await new GameShellPage(page).joinGame('Join Game in Progress');

    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState?: () => unknown } };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            return typeof api?.getMissionGateState === 'function';
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: { getAsteroidSamples?: () => unknown[] } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return api?.getAsteroidSamples?.().length ?? 0;
        }),
      )
      .toBeGreaterThan(0);

    const initialGate = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState: () => unknown } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getMissionGateState() as {
        steps: Array<{ key: string; status: string }>;
      };
    });

    expect(initialGate.steps.find((step) => step.key === 'identify_iron_asteroid')?.status).toBe('active');
    expect(initialGate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status).toBe('locked');

    const gateAfterForcedScan = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { forceCompleteIronScan: () => unknown | null } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.forceCompleteIronScan() as {
        steps: Array<{ key: string; status: string }>;
      } | null;
    });

    expect(gateAfterForcedScan).not.toBeNull();

    expect(gateAfterForcedScan!.steps.find((step) => step.key === 'identify_iron_asteroid')?.status).toBe('completed');
    expect(gateAfterForcedScan!.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status).toBe(
      'active',
    );

    const gateBeforeLaunch = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: {
            getMissionGateState: () => {
              steps: Array<{ key: string; status: string }>;
            } };
          };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getMissionGateState();
    });

    expect(gateBeforeLaunch.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status).toBe('locked');
    expect(gateBeforeLaunch.steps.find((step) => step.key === 'repair_scavenger_pod')?.status).toBe('locked');
  });

  test('drives deterministic scene reactions through local test utilities', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();

    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeLaunchItemHandler: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: { legacy?: {
                  getMissionGateState?: () => unknown;
                  getAsteroidSamples?: () => unknown[];
                } };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            return typeof api?.getMissionGateState === 'function' && (api?.getAsteroidSamples?.().length ?? 0) > 0;
          }),
        { timeout: 15000 },
      )
      .toBe(true);

    const firstSampleId = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { getAsteroidSamples: () => Array<{ id: string }> } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getAsteroidSamples()[0]?.id ?? null;
    });

    expect(firstSampleId).not.toBeNull();

    await page.evaluate((sampleId) => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { forceCompleteIronScan: (id?: string) => unknown } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      api!.forceCompleteIronScan(sampleId ?? undefined);
    }, firstSampleId);

    await expect
      .poll(async () =>
        page.evaluate((sampleId) => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: {
                getMissionGateState: () => { steps: Array<{ key: string; status: string }> };
                getAsteroidSamples: () => Array<{ id: string; serverCelestialBodyId: string | null }>;
              } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          const neutralizeStatus = gate.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status;
          return {
            neutralizeStatus,
          };
        }, firstSampleId),
      )
      .toEqual({ neutralizeStatus: 'active' });

    await page.evaluate((sampleId) => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: {
            forceTargetAsteroid: (id: string) => boolean;
            launchFromHotkey: (hotkey: 1 | 2 | 3 | 4 | 5) => void;
          } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      if (sampleId && api?.forceTargetAsteroid(sampleId)) {
        api.launchFromHotkey(1);
      }
    }, firstSampleId);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: {
                getMissionGateState: () => { steps: Array<{ key: string; status: string }> };
              } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          return {
            neutralize: gate.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status,
            manufacture: gate.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status,
          };
        }),
      )
      .toEqual({ neutralize: 'completed', manufacture: 'active' });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = window.__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          return {
            manufacture: gate.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status,
            repair: gate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status,
          };
        }),
      )
      .toEqual({ manufacture: 'active', repair: 'locked' });

  });

  test('preserves completed local gate when backend reports available without statusDetail', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();

    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'available',
      includeShipStatus: false,
    });

    await loginViaUI(page, mock);

    await page.evaluate(
      ({ missionId, characterId, playerName, shipId }) => {
        window.localStorage.setItem(
          `ship-exterior-mission-state::${missionId}::${playerName}::${characterId}::${shipId}`,
          JSON.stringify({
            missionId,
            characterId,
            activeObjectiveText: 'Mission objectives complete. Await further directives.',
            updatedAt: '2026-05-01T00:00:00.000Z',
            steps: [
              { key: 'identify_iron_asteroid', status: 'completed' },
              { key: 'neutralize_identified_asteroid', status: 'completed' },
              { key: 'manufacture_hull_patch_kit', status: 'completed' },
              { key: 'repair_scavenger_pod', status: 'completed' },
            ],
          }),
        );
      },
      {
        missionId: FIRST_TARGET_MISSION_ID,
        characterId: TEST_CHARACTER_ID,
        playerName: TEST_PLAYER,
        shipId: 'ship-1',
      },
    );

    await new GameShellPage(page).joinGame();
    await expect(page).toHaveURL(/opening-cold-boot/, { timeout: 15000 });
    await page.getByRole('button', { name: /Start Scanning/i }).click();
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState?: () => unknown } };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            return typeof api?.getMissionGateState === 'function';
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState: () => unknown } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState() as {
            steps: Array<{ key: string; status: string }>;
          };
          return gate.steps.find((step) => step.key === 'identify_iron_asteroid')?.status ?? 'missing';
        }),
      )
      .toBe('completed');

    const gateAfterBackendRefresh = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState: () => unknown } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getMissionGateState() as {
        steps: Array<{ key: string; status: string }>;
        activeObjectiveText: string;
      };
    });

    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'identify_iron_asteroid')?.status).toBe(
      'completed',
    );
    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status).toBe(
      'completed',
    );
    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status).toBe(
      'completed',
    );
    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'repair_scavenger_pod')?.status).toBe('completed');
    expect(gateAfterBackendRefresh.activeObjectiveText).toContain('Mission objectives complete');
  });

  test('preserves completed gate when backend reports active without statusDetail and local gate is fully completed', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();

    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeShipStatus: false,
    });

    await loginViaUI(page, mock);

    await page.evaluate(
      ({ missionId, characterId, playerName, shipId }) => {
        window.localStorage.setItem(
          `ship-exterior-mission-state::${missionId}::${playerName}::${characterId}::${shipId}`,
          JSON.stringify({
            missionId,
            characterId,
            activeObjectiveText: 'Mission objectives complete. Await further directives.',
            updatedAt: '2026-05-01T00:00:00.000Z',
            steps: [
              { key: 'identify_iron_asteroid', status: 'completed' },
              { key: 'neutralize_identified_asteroid', status: 'completed' },
              { key: 'manufacture_hull_patch_kit', status: 'completed' },
              { key: 'repair_scavenger_pod', status: 'completed' },
            ],
          }),
        );
      },
      {
        missionId: FIRST_TARGET_MISSION_ID,
        characterId: TEST_CHARACTER_ID,
        playerName: TEST_PLAYER,
        shipId: 'ship-1',
      },
    );

    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState?: () => unknown } };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            return typeof api?.getMissionGateState === 'function';
          }),
        { timeout: 15_000 },
      )
      .toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState: () => unknown } };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState() as {
            steps: Array<{ key: string; status: string }>;
          };
          return gate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status ?? 'missing';
        }),
      )
      .toBe('completed');

    const gateAfterBackendRefresh = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: { legacy?: { getMissionGateState: () => unknown } };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getMissionGateState() as {
        steps: Array<{ key: string; status: string }>;
        activeObjectiveText: string;
      };
    });

    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'identify_iron_asteroid')?.status).toBe(
      'completed',
    );
    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status).toBe(
      'completed',
    );
    expect(gateAfterBackendRefresh.steps.find((step) => step.key === 'repair_scavenger_pod')?.status).toBe('completed');
    expect(gateAfterBackendRefresh.activeObjectiveText).toContain('Mission objectives complete');
  });

  test('targeting an asteroid renders a static camera-facing lock-on bracket in the live scene', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });

    await expect
      .poll(
        async () =>
          page.evaluate(() => window.__shipExteriorBareSceneTestUtils?.legacy.getAsteroidSamples().length ?? 0),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);

    const sampleIds = await page.evaluate(() =>
      (window.__shipExteriorBareSceneTestUtils?.legacy.getAsteroidSamples() ?? []).map((sample) => sample.id),
    );
    const sampleId = sampleIds[0];
    expect(sampleId).toBeTruthy();

    const readBracket = async (id: string) =>
      page.evaluate(
        (asteroidId) => window.__shipExteriorBareSceneTestUtils?.legacy.getAsteroidTargetBracket(asteroidId) ?? null,
        id,
      );

    const renderedFrameCount = async () =>
      page.evaluate(() => window.__shipExteriorBareSceneTestUtils?.snapshotActiveContext()?.renderedFrameCount ?? 0);

    // Wait in rendered frames rather than wall-clock time: CI has no GPU, so Chromium
    // falls back to SwiftShader software rendering and a fixed timeout can cover far
    // fewer frames there than locally.
    const advanceFrames = async (frames: number) => {
      const start = await renderedFrameCount();
      await expect.poll(renderedFrameCount, { timeout: 30_000 }).toBeGreaterThan(start + frames);
    };

    // An untargeted asteroid must carry no bracket, so the bracket alone signals target lock.
    await expect.poll(async () => (await readBracket(sampleId))?.present ?? null, { timeout: 15_000 }).toBe(false);

    const targeted = await page.evaluate(
      (asteroidId) => window.__shipExteriorBareSceneTestUtils?.legacy.forceTargetAsteroid(asteroidId) ?? false,
      sampleId,
    );
    expect(targeted).toBe(true);

    await expect.poll(async () => (await readBracket(sampleId))?.segmentCount ?? 0, { timeout: 15_000 }).toBe(8);

    const first = await readBracket(sampleId);
    // Let many frames render while the asteroid keeps spinning and orbiting.
    await advanceFrames(30);
    const second = await readBracket(sampleId);

    expect(first?.present).toBe(true);
    expect(second?.present).toBe(true);

    // The bracket is a static lock-on frame: arms never move, resize, or pulse between frames.
    expect(second?.armPositions).toEqual(first?.armPositions);
    expect(second?.armOpacity).toBe(first?.armOpacity);

    // Its world scale stays uniform (no shear from the asteroid's stretched silhouette)
    // and constant while the asteroid holds its size.
    for (const snapshot of [first, second]) {
      expect(snapshot!.worldScale.x).toBeCloseTo(snapshot!.worldScale.y, 5);
      expect(snapshot!.worldScale.y).toBeCloseTo(snapshot!.worldScale.z, 5);
    }

    // ...and it stays squarely facing the camera despite the asteroid's own spin.
    const angleToCamera = (snapshot: NonNullable<Awaited<ReturnType<typeof readBracket>>>) => {
      const dot =
        snapshot.worldQuaternion.x * snapshot.cameraWorldQuaternion.x +
        snapshot.worldQuaternion.y * snapshot.cameraWorldQuaternion.y +
        snapshot.worldQuaternion.z * snapshot.cameraWorldQuaternion.z +
        snapshot.worldQuaternion.w * snapshot.cameraWorldQuaternion.w;
      return 2 * Math.acos(Math.min(1, Math.abs(dot)));
    };
    expect(angleToCamera(first!)).toBeLessThan(0.01);
    expect(angleToCamera(second!)).toBeLessThan(0.01);

    // Moving the lock to another asteroid tears the bracket down on the previous one.
    const otherSampleId = sampleIds.find((id) => id !== sampleId);
    test.skip(!otherSampleId, 'Scene needs a second asteroid to verify lock hand-off.');

    const retargeted = await page.evaluate(
      (asteroidId) => window.__shipExteriorBareSceneTestUtils?.legacy.forceTargetAsteroid(asteroidId) ?? false,
      otherSampleId!,
    );
    expect(retargeted).toBe(true);

    await expect.poll(async () => (await readBracket(sampleId))?.present ?? null, { timeout: 15_000 }).toBe(false);
    await expect
      .poll(async () => (await readBracket(otherSampleId!))?.segmentCount ?? 0, { timeout: 15_000 })
      .toBe(8);
  });
});
