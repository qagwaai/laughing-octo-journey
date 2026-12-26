import { expect, test } from '@playwright/test';
import type { ContactListRequest } from '../../src/app/model/contact-list';
import type { NpcCallRequest } from '../../src/app/model/npc-call';
import type { ShipExteriorBareSceneTestApi } from '../../src/app/scene/ship-exterior/ship-exterior-bare-scene-test-api';
import { contactsResponse, openMessageCenterContacts } from '../fixtures/contacts-scenario';
import { firstTargetCelestialBodies } from '../fixtures/first-target-full-mission-flow-scenario';
import {
  registerMissionCharacterList,
  registerMissionGameJoin,
  registerMissionList,
  registerMissionShipListByOwner,
  starterScanner,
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
// This ID's seeded asteroid mesh is directly in front of the default ship-1 camera.
const IRON_BODY_ID = 'cb-iron-2913';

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
    missionStatus: 'active' | 'available' | 'completed';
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

  const inventory = [baseDroneInventoryItem(), includeSensorArray ? sensorArrayInventoryItem() : starterScanner(TEST_CHARACTER_ID)];
  const celestialBodies = firstTargetCelestialBodies(TEST_CHARACTER_ID);
  celestialBodies[0] = { ...celestialBodies[0], id: IRON_BODY_ID };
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
  mock.on('encounter-list-request', () => ({
    event: 'encounter-list-response',
    data: { success: true, message: '', characterId: TEST_CHARACTER_ID, shipId: ship.id, encounters: [] },
  }));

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

  test('hover reveals Iron only after Forge accepts the scan, without setting a target lock', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, {
      missionStatus: 'active',
      includeSensorArray: true,
    });

    const scans: unknown[] = [];
    const writes: unknown[] = [];
    mock.on('celestial-body-upsert-request', (request) => {
      writes.push(request);
      return { event: 'celestial-body-upsert-response', data: { success: false, message: 'Unexpected write' } };
    });
    mock.on('target-scan-request', (request) => {
      scans.push(request);
      return {
        event: 'target-scan-response',
        data: scans.length === 1
          ? { success: false, message: 'Refused', reason: 'out-of-range' }
          : { success: true, message: 'Scan complete', characterId: TEST_CHARACTER_ID, shipId: 'ship-1',
              targetType: 'asteroid', targetId: IRON_BODY_ID, distanceKm: 16.4 },
      };
    });

    await page.clock.install();
    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    const canvas = page.locator('canvas.ship-scene-canvas:visible');
    const hover = async () => {
      await expect.poll(async () => {
        await canvas.hover();
        return page.evaluate(() => window.__shipExteriorBareSceneTestUtils?.legacy.getHoveredAsteroidId());
      }).toBe(IRON_BODY_ID);
      await page.clock.fastForward(2500);
    };
    const scanState = () => page.evaluate((id) => {
      const api = window.__shipExteriorBareSceneTestUtils!.legacy;
      return {
        scanned: api.getAsteroidSamples().find((sample) => sample.id === id)?.scanned,
        identify: api.getMissionGateState().steps.find((step) => step.key === 'identify_iron_asteroid')?.status,
        targeted: api.getTargetedAsteroidId(),
      };
    }, IRON_BODY_ID);
    await hover();
    await expect(page.getByRole('alert').filter({ hasText: 'Move within sensor range' })).toBeVisible();
    expect(await scanState()).toEqual({ scanned: false, identify: 'active', targeted: null });

    await hover();
    await expect.poll(scanState).toEqual({ scanned: true, identify: 'completed', targeted: null });
    expect(scans).toHaveLength(2);
    for (const request of scans) {
      expect(request).toMatchObject({
        targetType: 'asteroid', targetId: IRON_BODY_ID, shipId: 'ship-1', characterId: TEST_CHARACTER_ID,
      });
    }
    expect(writes).toEqual([]);

    const scanStateAfterCompletion = await page.evaluate((id) => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;

      if (!api || !id) {
        return null;
      }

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
    }, IRON_BODY_ID);

    expect(scanStateAfterCompletion).not.toBeNull();
    expect(scanStateAfterCompletion?.scanned).toBe(true);
    expect(scanStateAfterCompletion?.scanProgress).toBe(100);
    expect(scanStateAfterCompletion?.targeted).toBeNull();
    expect(scanStateAfterCompletion?.holdCandidate).toBe(IRON_BODY_ID);
    expect(scanStateAfterCompletion?.holdStarted).toBe(true);
  });

  test('debug TARGET IRON requests a real Forge scan and targets the Iron only after success', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, { missionStatus: 'active', includeSensorArray: true });

    const scans: Array<{ targetType?: string; targetId?: string }> = [];
    const writes: unknown[] = [];
    mock.on('celestial-body-upsert-request', (request) => {
      writes.push(request);
      return { event: 'celestial-body-upsert-response', data: { success: false, message: 'Unexpected write' } };
    });
    const responses = [
      () => ({ success: false, message: 'Refused', reason: 'out-of-range' }),
      () => ({ success: true, message: 'Scan complete', characterId: TEST_CHARACTER_ID, shipId: 'ship-1',
        targetType: 'asteroid', targetId: 'some-other-body', distanceKm: 16.4 }),
      (targetId?: string) => ({ success: true, message: 'Scan complete', characterId: TEST_CHARACTER_ID, shipId: 'ship-1',
        targetType: 'asteroid', targetId, distanceKm: 16.4 }),
    ];
    mock.on('target-scan-request', (request) => {
      const payload = request as { targetType?: string; targetId?: string };
      scans.push(payload);
      return { event: 'target-scan-response', data: responses[scans.length - 1](payload.targetId) };
    });

    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    const targetIron = page.getByRole('button', { name: 'TARGET IRON' });
    await expect(targetIron).toBeEnabled();
    const state = () => page.evaluate((id) => {
      const api = window.__shipExteriorBareSceneTestUtils!.legacy;
      return {
        scanned: api.getAsteroidSamples().find((sample) => sample.id === id)?.scanned,
        identify: api.getMissionGateState().steps.find((step) => step.key === 'identify_iron_asteroid')?.status,
        targeted: api.getTargetedAsteroidId(),
      };
    }, IRON_BODY_ID);
    const unchanged = { scanned: false, identify: 'active', targeted: null };

    await targetIron.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Move within sensor range' })).toBeVisible();
    expect(await state()).toEqual(unchanged);

    await targetIron.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Ship communications unavailable' })).toBeVisible();
    expect(await state()).toEqual(unchanged);

    await targetIron.click();
    await expect.poll(state).toEqual({ scanned: true, identify: 'completed', targeted: IRON_BODY_ID });
    await expect(page.getByText('Scan an iron asteroid before targeting it.')).toHaveCount(0);
    expect(scans).toHaveLength(3);
    for (const request of scans) {
      expect(request).toMatchObject({
        targetType: 'asteroid', targetId: IRON_BODY_ID, shipId: 'ship-1', characterId: TEST_CHARACTER_ID,
      });
    }
    expect(writes).toEqual([]);
  });

  function registerJaxEncounter(mock: SocketIOMock) {
    const actor = { success: true, message: '', characterId: TEST_CHARACTER_ID, shipId: 'ship-1' };
    const encounter = {
      encounterId: 'encounter-7', shipId: 'npc-ship', ownerType: 'npc-friendly', label: 'Unidentified mining ship',
      model: 'Mining Skiff', tier: 1, distanceKm: 10.64, broadcast: null, saved: false,
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 999991, y: 1.4, z: 5.5 }, epochMs: 1 },
    };
    const broadcast = {
      npcId: 'npc-jax', captainName: 'Jax', shipName: 'Prospector’s Luck',
      homePort: 'Mars Station', destination: 'Local mining site',
    };
    const adds: unknown[] = [];
    let identified = false;
    const snapshot = () => ({ ...encounter, broadcast: identified ? broadcast : null, saved: adds.length > 0 });
    mock.on('encounter-list-request', () => ({
      event: 'encounter-list-response', data: { ...actor, encounters: [snapshot()] },
    }));
    mock.on('target-scan-request', (request) => {
      const { targetId, targetType } = request as { targetId: string; targetType: string };
      if (targetType === 'ship' && targetId === encounter.encounterId) identified = true;
      return {
        event: 'target-scan-response',
        data: {
          ...actor, targetId, targetType, distanceKm: encounter.distanceKm,
          ...(targetType === 'ship' && { encounter: snapshot() }),
        },
      };
    });
    mock.on('contact-add-request', (request) => {
      adds.push(request);
      return { event: 'contact-add-response', data: { ...actor, saved: true, npcId: broadcast.npcId } };
    });
    return { actor, adds, snapshot, broadcast };
  }

  test('scans the fleet encounter, reopens it and saves Jax without changing asteroid target lock', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, { missionStatus: 'active', includeSensorArray: true });
    const { adds } = registerJaxEncounter(mock);
    await page.clock.install();
    await loginViaUI(page, mock);
    await new GameShellPage(page).joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:opening-cold-boot-scan/, { timeout: 15000 });
    const scan = page.getByRole('button', { name: /Scan.*Unidentified mining ship/i });
    await expect(scan).toBeVisible();

    const initialState = await page.evaluate(() => {
      const api = window.__shipExteriorBareSceneTestUtils?.legacy;
      const jaxsShip = api?.getScannableShipSamples().find((sample) => sample.id === 'encounter-7') ?? null;
      return {
        jaxsShip,
        targetedAsteroidId: api?.getTargetedAsteroidId() ?? null,
        targetHoldCandidateId: api?.getTargetHoldCandidateId() ?? null,
      };
    });

    expect(initialState.jaxsShip).toMatchObject({
      id: 'encounter-7',
      scanned: false,
      scanProgress: 0,
    });
    expect(initialState.targetedAsteroidId).toBeNull();
    expect(initialState.targetHoldCandidateId).toBeNull();

    const panel = page.locator('app-asteroid-scan-detail-panel');
    await expect(panel).not.toContainText('Jax');
    await scan.click();
    await expect(scan).toBeDisabled();
    await page.clock.fastForward(2500);
    await expect(panel).toContainText('Prospector’s Luck');
    await expect(panel).toContainText('Mars Station');
    await expect(panel).toContainText('Local mining site');
    await expect(panel).toContainText('Jax');
    await panel.getByRole('button', { name: 'Dismiss' }).click();
    await expect(panel).not.toContainText('Jax');
    await page.getByRole('button', { name: /View scan.*Prospector/i }).click();
    expect(adds).toHaveLength(0);
    await panel.getByRole('button', { name: 'Add to Contacts' }).click();
    await expect(panel).toContainText('Saved to Contacts');
    expect(adds).toEqual([expect.objectContaining({ encounterId: 'encounter-7', npcId: 'npc-jax' })]);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = window.__shipExteriorBareSceneTestUtils?.legacy;
          const jaxsShip = api?.getScannableShipSamples().find((sample) => sample.id === 'encounter-7') ?? null;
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

  test('resumes a skipped Jax scan, refreshes open Contacts and unlocks The Local Hub on answer', async ({ page }) => {
    const mock = new SocketIOMock(page);
    await mock.setup();
    registerShipExteriorSessionHandlers(mock, { missionStatus: 'completed' });
    const { actor, snapshot, broadcast } = registerJaxEncounter(mock);
    const { npcId, captainName } = broadcast;
    const distanceKm = snapshot().distanceKm;
    const delay = { distanceKm, oneWaySeconds: distanceKm / 299792.458 };
    const actions: NpcCallRequest[] = [];
    let answered = false;
    mock.on('list-missions-request', () => {
      const encounter = snapshot();
      const objective = answered ? 'completed' : encounter.saved ? 'call' : encounter.broadcast ? 'add' : 'scan';
      return {
        event: 'list-missions-response',
        data: {
          success: true, message: '', playerName: TEST_PLAYER, characterId: TEST_CHARACTER_ID,
          missions: [
            { missionId: FIRST_TARGET_MISSION_ID, status: 'completed' },
            { missionId: 'jax-first-call', status: answered ? 'completed' : 'active' },
          ],
          firstCall: { assigneeCharacterId: TEST_CHARACTER_ID, encounterId: encounter.encounterId, objective },
        },
      };
    });
    mock.on('contact-list-request', (request) => ({
      event: 'contact-list-response',
      data: contactsResponse(request as ContactListRequest, snapshot().saved ? [{
        npcId, name: captainName, status: 'available', saved: true, callable: true, callReason: null, ...delay,
      }] : []),
    }));
    mock.on('npc-bust-read-request', () => ({
      event: 'npc-bust-read-response',
      data: {
        success: true, message: '', npcId, deterministicSeed: 'npc-jax-v1',
        descriptor: {
          schemaVersion: 'sw-15-m1-v1', presetVersion: 'v1', faceShape: 'angular', skinTone: 'medium',
          hairStyle: 'short-crop', hairColor: 'silver', eyeStyle: 'almond', eyeColor: 'amber',
          expressionPreset: 'warm', apparelAccent: 'none', facialHair: 'full-beard', scar: 'brow-left', tattoo: 'none',
        },
      },
    }));
    mock.on('call-log-request', () => ({
      event: 'call-log-response',
      data: { ...actor, hasMore: false, entries: actions.length ? [{
        callId: actions[0].callId, characterId: TEST_CHARACTER_ID, shipId: actor.shipId,
        speakerName: 'Scout Alpha', npcId, captainName, startedAt: '2026-12-22T10:00:00Z',
        answeredAt: answered ? '2026-12-22T10:00:01Z' : null,
        outcome: actions.at(-1)?.action === 'hang-up' ? 'hung-up' : answered ? 'answered' : 'connecting',
      }] : [] },
    }));
    mock.on('npc-call-request', (request) => {
      const turn = request as NpcCallRequest;
      actions.push(turn);
      if (turn.action === 'poll') answered = true;
      const ended = turn.action === 'hang-up';
      return {
        event: 'npc-call-response',
        data: { ...actor, call: {
          callId: turn.callId, npcId, ...delay, notice: null,
          state: ended ? 'hung-up' : answered ? 'answered' : 'connecting',
          revision: ended ? 2 : answered ? 1 : 0,
          line: answered && !ended ? 'Hello! Looks like you might be in a bit of trouble...' : null,
          choices: answered && !ended ? [{ choiceId: 'repairs', text: 'Where can I get repairs?' }] : [],
        } },
      };
    });
    await page.clock.install();
    await loginViaUI(page, mock);
    const shell = new GameShellPage(page);
    await shell.joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/right:mission-board/);
    const board = page.locator('app-mission-board-page');
    await expect(board.locator('.mission-item--locked').filter({ hasText: 'The Local Hub' })).toBeVisible();
    await board.getByRole('button', { name: 'Close panel' }).click();
    await expect(board).not.toBeAttached();
    await openMessageCenterContacts(page);
    await expect(page.getByTestId('contacts-empty')).toBeVisible();
    const objective = page.locator('.ship-exterior-bare-scene__objective');
    await page.getByRole('button', { name: /Scan.*Unidentified mining ship/i }).click();
    await page.clock.fastForward(10_100);
    await expect(objective).toContainText('Select the identified ship');
    await page.getByRole('button', { name: 'Add to Contacts' }).click();
    const videoCall = page.getByRole('button', { name: 'Video call Jax' });
    await expect(videoCall).toBeEnabled();
    await shell.openMissionBoard();
    await expect(board).toContainText('start a video call with Jax');
    await openMessageCenterContacts(page);
    await videoCall.click();
    await expect(page.getByTestId('active-call')).toHaveAttribute('data-npc-id', npcId);
    await expect(page.getByTestId('call-line')).toHaveText('Jax: Hello! Looks like you might be in a bit of trouble...');
    const portrait = page.getByTestId('call-portrait');
    await expect(portrait).toHaveAttribute('src', '/images/portraits/angular__medium__short-crop__silver__almond__amber__warm__none__full-beard__brow-left__none.jpeg');
    await expect(portrait).toHaveJSProperty('naturalWidth', 1024);
    await expect(board.locator('[data-lane-item="available"]').filter({ hasText: 'The Local Hub' })).toBeVisible();
    await board.getByRole('button', { name: 'Close panel' }).click();
    await expect(board).not.toBeAttached();
    await expect(page.locator('canvas.ship-scene-canvas:visible')).toBeVisible();
    expect(actions[0]).toMatchObject({ action: 'dial', characterId: TEST_CHARACTER_ID, shipId: 'ship-1', npcId });
    expect(actions.some((turn) => turn.action === 'reply')).toBe(false);
    await page.getByTestId('call-hang-up').click();
    const log = page.getByTestId('call-log-table').locator('[data-outcome="hung-up"][data-npc-id="npc-jax"]');
    await expect(log).toContainText('Scout Alpha');
    await expect(log).toHaveAttribute('data-call-id', actions[0].callId);
    expect(new Set(actions.map((turn) => turn.callId)).size).toBe(1);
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
