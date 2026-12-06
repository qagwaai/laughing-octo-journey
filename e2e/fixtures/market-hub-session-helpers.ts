import { TEST_PLAYER } from '../helpers/auth-helper';
import { characterListResponse } from './character-list-scenario';
import { gameJoinResponse } from './shared-session-bootstrap';
import type { SocketIOMock } from './socket-mock';

type RegisterMarketSessionOptions = {
  character: { id: string; [key: string]: unknown };
  ships: any[];
  playerName?: string;
};

export function registerMarketCharacterList(mock: SocketIOMock, character: object, playerName = TEST_PLAYER): void {
  mock.on('character-list-request', () => ({
    event: 'character-list-response',
    data: characterListResponse([character], playerName),
  }));
}

export function registerMarketGameJoin(mock: SocketIOMock): void {
  mock.on('game-join-request', gameJoinResponse);
}

export function registerMarketShipListByOwner(
  mock: SocketIOMock,
  characterId: string,
  ships: any[],
  playerName = TEST_PLAYER,
): void {
  mock.on('ship-list-by-owner-request', () => ({
    event: 'ship-list-by-owner-response',
    data: {
      success: true,
      message: '',
      playerName,
      characterId,
      ships,
    },
  }));
}

export function registerMarketSharedSession(mock: SocketIOMock, options: RegisterMarketSessionOptions): void {
  const { character, ships, playerName = TEST_PLAYER } = options;

  registerMarketCharacterList(mock, character, playerName);
  registerMarketGameJoin(mock);
  registerMarketShipListByOwner(mock, character.id, ships, playerName);
}
