import type { Page } from '@playwright/test';
import { characterListResponse as buildCharacterListResponse } from './character-list-scenario';
import { SocketIOMock } from './socket-mock';

export const REGISTER_RESPONSE = {
  success: true,
  message: 'Registration successful!',
  playerId: 'player-id-001',
};

export const LOGIN_RESPONSE = {
  success: true,
  message: 'Login successful!',
  sessionKey: 'session-001',
  playerId: 'player-id-001',
};

export function characterListResponse(playerName: string) {
  return buildCharacterListResponse([], playerName, '');
}

export async function setupSuccessfulRegistrationMock(page: Page) {
  const mock = new SocketIOMock(page);
  const loginRequests: unknown[] = [];
  await mock.setup();

  mock.on('register', () => ({
    event: 'register-response',
    data: REGISTER_RESPONSE,
  }));

  mock.on('login', (request) => {
    loginRequests.push(request);
    return { event: 'login-response', data: LOGIN_RESPONSE };
  });

  return { mock, loginRequests };
}
