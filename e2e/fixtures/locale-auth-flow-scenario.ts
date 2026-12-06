import type { Page } from '@playwright/test';
import { characterListResponse as buildCharacterListResponse } from './character-list-scenario';
import { SocketIOMock } from './socket-mock';
export { openLoginAndWaitForSocket } from '../helpers/auth-helper';

export const TEST_PLAYER = 'localeplayer';

export const TEST_PASSWORD = 'testpassword123';

export function characterListResponse() {
  return buildCharacterListResponse(
    [
      {
        id: 'char-1',
        characterName: 'Nova',
        level: 4,
      },
    ],
    TEST_PLAYER,
    '',
  );
}

export async function setupLoginSuccessMock(page: Page) {
  const mock = new SocketIOMock(page);
  await mock.setup();

  const loginResponse = {
    success: true,
    message: 'Login successful',
    playerId: 'player-id-001',
    sessionKey: 'session-key-001',
  };

  mock.on('login', () => ({
    event: 'login-response',
    data: loginResponse,
  }));

  mock.on('character-list-request', () => ({
    event: 'character-list-response',
    data: characterListResponse(),
  }));

  return { mock, loginResponse, TEST_PLAYER };
}
