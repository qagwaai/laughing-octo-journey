import type { Page } from '@playwright/test';
import type { CelestialBodyListItem } from '../../src/app/model/celestial-body-list';
import { loginViaUI, TEST_PLAYER } from '../helpers/auth-helper';
import { GameShellPage } from '../page-objects/game-shell.page';
import { characterListResponse as buildCharacterListResponse } from './character-list-scenario';
import { missionUpsertCorrelationEcho, starterScanner } from './mission-session-helpers';
import { gameJoinResponse } from './shared-session-bootstrap';
import { SocketIOMock } from './socket-mock';

export const FIRST_TARGET_MISSION_ID = 'first-target';
export const TEST_CHARACTER_ID = 'char-first-target';

export function firstTargetCelestialBodies(characterId: string): CelestialBodyListItem[] {
  return Array.from({ length: 5 }, (_, index) => {
    const id = `cb-${characterId}-first-target-${index + 1}`;
    return {
      id,
      catalogId: `sol-${id}`,
      sourceScanId: id,
      createdByCharacterId: characterId,
      bodyType: 'asteroid',
      surfaceArchetype: 'asteroid',
      displayName: `Asteroid ${index + 1}`,
      missionId: FIRST_TARGET_MISSION_ID,
      missionInstanceId: `mission-${characterId}-first-target`,
      createdAt: '2024-05-06T12:53:20.000Z',
      updatedAt: '2024-05-06T12:53:20.000Z',
      state: 'unscanned',
      destroyedAt: null,
      destroyedReason: null,
      debrisSeed: null,
      debris: [],
      spatial: {
        solarSystemId: 'sol',
        frame: 'barycentric',
        positionKm: { x: 1_000_014 + index * 2, y: 3 + index, z: -8 + index },
        epochMs: 1715000000000,
      },
      motion: {
        velocityKmPerSec: { x: 0, y: 0, z: 0 },
        angularVelocityRadPerSec: { x: 0, y: 0, z: 0 },
      },
      physical: { estimatedMassKg: 1.2e9, estimatedDiameterM: 140 },
      composition: { material: 'Iron', rarity: 'Common', textureColor: '#8f99a7' },
      observability: { visibility: 'visible', scanState: 'unscanned' },
    };
  });
}

/**
 * Celestial body upsert captured from the socket mock.
 *
 * `requestIdentity.operation` identifies scan-completion writes to backend bodies.
 */
export interface CapturedCelestialBodyUpsert {
  celestialBody?: { id?: string; sourceScanId?: string };
  requestIdentity?: { operation?: string; containerId?: string };
}

export async function setupFirstTargetFlowTest(
  page: Page,
  options?: { includeIronInShipInventory?: boolean; includeHullPatchKit?: boolean; autoJoin?: boolean },
): Promise<{
  mock: SocketIOMock;
  gameShell: GameShellPage;
  missionUpsertRequests: Array<{ status?: string }>;
  celestialBodyUpsertRequests: CapturedCelestialBodyUpsert[];
  launchItemRequests: Array<{ targetCelestialBodyId?: string }>;
}> {
  const mock = new SocketIOMock(page);
  const gameShell = new GameShellPage(page);
  const missionUpsertRequests: Array<{ status?: string }> = [];
  const celestialBodyUpsertRequests: CapturedCelestialBodyUpsert[] = [];
  const launchItemRequests: Array<{ targetCelestialBodyId?: string }> = [];

  await mock.setup();
  configureFirstTargetFlowMock(mock, missionUpsertRequests, celestialBodyUpsertRequests, launchItemRequests, {
    includeIronInShipInventory: options?.includeIronInShipInventory,
    includeHullPatchKit: options?.includeHullPatchKit,
  });

  await loginViaUI(page, mock);

  if (options?.autoJoin !== false) {
    await gameShell.joinGame('Join Game in Progress');
  }

  return { mock, gameShell, missionUpsertRequests, celestialBodyUpsertRequests, launchItemRequests };
}

export function configureFirstTargetFlowMock(
  mock: SocketIOMock,
  missionUpsertRequests: Array<{ status?: string }>,
  celestialBodyUpsertRequests: CapturedCelestialBodyUpsert[],
  launchItemRequests: Array<{ targetCelestialBodyId?: string }>,
  options?: { includeIronInShipInventory?: boolean; includeHullPatchKit?: boolean },
): void {
  const celestialBodies = firstTargetCelestialBodies(TEST_CHARACTER_ID);
  const destroyedBodyIds = new Set<string>();
  const pickMissionStatus = (value: unknown): string | undefined => {
    if (!value || typeof value !== 'object') {
      return undefined;
    }

    const queue: unknown[] = [value];
    const visited = new Set<unknown>();
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || typeof current !== 'object' || visited.has(current)) {
        continue;
      }
      visited.add(current);

      const node = current as Record<string, unknown>;
      const statusCandidate = node.status;
      if (typeof statusCandidate === 'string') {
        const normalized = statusCandidate.trim().toLowerCase();
        if (normalized === 'active' || normalized === 'completed' || normalized === 'available') {
          return normalized;
        }
      }

      for (const child of Object.values(node)) {
        if (child && typeof child === 'object') {
          queue.push(child);
        }
      }
    }

    return undefined;
  };

  const shipInventory = [
    {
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
    },
  ];
  let hullPatchKitManufactured = options?.includeHullPatchKit === true;

  if (options?.includeIronInShipInventory) {
    shipInventory.push({
      id: 'item-iron-1',
      itemType: 'iron-raw-material',
      displayName: 'Iron (raw material)',
      launchable: false,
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
    });
  }

  mock.on('character-list-request', () => ({
    event: 'character-list-response',
    data: buildCharacterListResponse(
      [
        {
          id: TEST_CHARACTER_ID,
          characterName: 'Scout Alpha',
          level: 2,
          missions: [{ missionId: FIRST_TARGET_MISSION_ID, status: 'active' }],
        },
      ],
      TEST_PLAYER,
      '',
    ),
  }));

  mock.on('game-join-request', gameJoinResponse);

  mock.on('list-missions-request', () => {
    const repaired = missionUpsertRequests.some((request) => request.status === 'completed');
    return {
      event: 'list-missions-response',
      data: {
        success: true,
        message: '',
        playerName: TEST_PLAYER,
        characterId: TEST_CHARACTER_ID,
        missions: [
          { missionId: FIRST_TARGET_MISSION_ID, status: repaired ? 'completed' : 'active' },
          ...(repaired ? [{ missionId: 'jax-first-call', status: 'active' }] : []),
        ],
        ...(repaired && {
          firstCall: { assigneeCharacterId: TEST_CHARACTER_ID, encounterId: 'encounter-7', objective: 'scan' },
        }),
      },
    };
  });

  mock.on('ship-list-by-owner-request', () => ({
    event: 'ship-list-by-owner-response',
    data: {
      success: true,
      message: '',
      playerName: TEST_PLAYER,
      characterId: TEST_CHARACTER_ID,
      ships: [
        {
          id: 'ship-1',
          name: 'Starter Pod',
          model: 'Scavenger Pod',
          status: 'Damaged',
          inventory: [
            ...shipInventory,
            starterScanner(TEST_CHARACTER_ID),
            ...(hullPatchKitManufactured
              ? [
                  {
                    id: 'item-hull-patch-kit-1',
                    itemType: 'hull-patch-kit',
                    displayName: 'Hull Patch Kit',
                    launchable: false,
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
                  },
                ]
              : []),
          ],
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
        },
      ],
    },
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
    celestialBodyUpsertRequests.push(request as CapturedCelestialBodyUpsert);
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

  mock.on('launch-item-request', (request) => {
    launchItemRequests.push(request as { targetCelestialBodyId?: string });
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

  mock.on('mission-upsert-request', (request) => {
    missionUpsertRequests.push({
      status: pickMissionStatus(request),
    });
    return {
      event: 'mission-upsert-response',
      data: {
        success: true,
        message: '',
        playerName: TEST_PLAYER,
        characterId: TEST_CHARACTER_ID,
        ...missionUpsertCorrelationEcho(request),
      },
    };
  });

  mock.on('ship-upsert-request', (request) => {
    const payload = request as { ship?: Record<string, unknown> };
    return {
      event: 'ship-upsert-response',
      data: {
        success: true,
        message: '',
        playerName: TEST_PLAYER,
        characterId: TEST_CHARACTER_ID,
        ship: payload.ship ?? {},
      },
    };
  });

  mock.on('item-upsert-request', (request) => {
    const payload = request as {
      item?: {
        id?: string;
        itemType?: string;
        displayName?: string;
        launchable?: boolean;
        state?: string;
        damageStatus?: string;
        container?: { containerType: 'ship'; containerId: string } | null;
        owningPlayerId?: string;
        owningCharacterId?: string;
      };
    };
    const item = payload.item ?? {};
    if (item.itemType === 'hull-patch-kit' && item.state === 'contained') {
      hullPatchKitManufactured = true;
    }
    return {
      event: 'item-upsert-response',
      data: {
        success: true,
        message: '',
        item: {
          id: item.id ?? `itm-${Date.now()}`,
          itemType: item.itemType ?? 'hull-patch-kit',
          displayName: item.displayName ?? 'Hull Patch Kit',
          launchable: item.launchable ?? false,
          state: item.state ?? 'contained',
          damageStatus: item.damageStatus ?? 'intact',
          container: item.container ?? { containerType: 'ship', containerId: 'ship-1' },
          owningPlayerId: item.owningPlayerId ?? TEST_PLAYER,
          owningCharacterId: item.owningCharacterId ?? TEST_CHARACTER_ID,
          kinematics: null,
          destroyedAt: null,
          destroyedReason: null,
          discoveredAt: null,
          discoveredByCharacterId: null,
          createdAt: '2026-05-01T00:00:00.000Z',
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
      },
    };
  });
}
