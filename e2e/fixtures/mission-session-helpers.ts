import { TEST_PLAYER } from '../helpers/auth-helper';
import { characterListResponse } from './character-list-scenario';
import { gameJoinResponse } from './shared-session-bootstrap';
import type { SocketIOMock } from './socket-mock';

type MissionListOptions = {
  characterId: string;
  missions: any[];
  playerName?: string;
  message?: string;
  requestEvent?: 'list-missions-request' | 'mission-list-request';
  responseEvent?: 'list-missions-response' | 'mission-list-response';
};

type ShipListOptions = {
  characterId: string;
  ships: any[];
  playerName?: string;
  message?: string;
};

export function starterScanner(characterId: string, shipId = 'ship-1', playerName = TEST_PLAYER) {
  return {
    id: 'sensor-1', itemType: 'sensor-array', displayName: 'Sensor Array', tier: 1,
    launchable: false, state: 'contained', damageStatus: 'intact',
    container: { containerType: 'ship', containerId: shipId },
    owningPlayerId: playerName, owningCharacterId: characterId,
    createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-05-01T00:00:00.000Z',
  };
}

export function registerMissionCharacterList(mock: SocketIOMock, characters: object[], playerName = TEST_PLAYER): void {
  mock.on('character-list-request', () => ({
    event: 'character-list-response',
    data: characterListResponse(characters, playerName),
  }));
}

export function registerMissionGameJoin(mock: SocketIOMock): void {
  mock.on('game-join-request', gameJoinResponse);
}

/**
 * Correlation fields a mission-upsert response must echo back.
 *
 * `MissionService` drops any mission-upsert response whose `correlationId` or
 * `requestIdentity` does not match the pending request, so a fixture that omits them
 * leaves every mission sync to settle through its full 5s timeout.
 */
export function missionUpsertCorrelationEcho(request: unknown): {
  correlationId?: string;
  requestIdentity?: unknown;
} {
  const payload = (request ?? {}) as { correlationId?: string; requestIdentity?: unknown };
  return {
    ...(payload.correlationId ? { correlationId: payload.correlationId } : {}),
    ...(payload.requestIdentity ? { requestIdentity: payload.requestIdentity } : {}),
  };
}

export function registerMissionShipListByOwner(mock: SocketIOMock, options: ShipListOptions): void {
  const { characterId, ships, playerName = TEST_PLAYER, message = '' } = options;
  mock.on('ship-list-by-owner-request', () => ({
    event: 'ship-list-by-owner-response',
    data: {
      success: true,
      message,
      playerName,
      characterId,
      ships,
    },
  }));
}

export function registerMissionList(mock: SocketIOMock, options: MissionListOptions): void {
  const {
    characterId,
    missions,
    playerName = TEST_PLAYER,
    message = '',
    requestEvent = 'list-missions-request',
    responseEvent = 'list-missions-response',
  } = options;
  mock.on(requestEvent, () => ({
    event: responseEvent,
    data: {
      success: true,
      message,
      playerName,
      characterId,
      missions,
    },
  }));
}
