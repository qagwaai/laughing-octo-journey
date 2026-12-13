import { expect, Page } from '@playwright/test';
import { SocketIOMock } from '../fixtures/socket-mock';

export const TEST_PLAYER = 'testplayer';
export const TEST_PASSWORD = 'testpassword123';
export const TEST_SESSION_KEY = 'test-session-key-abc123';

const SOCKET_CONNECTION_TIMEOUT_MS = 10_000;

/**
 * Opens the login route and waits for the mock's authoritative namespace handshake.
 */
export async function openLoginAndWaitForSocket(page: Page, mock: SocketIOMock): Promise<void> {
  await page.goto('/(left:login)', { waitUntil: 'domcontentloaded' });

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const connectionTimeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new Error(`Socket.IO mock did not complete its namespace connection within ${SOCKET_CONNECTION_TIMEOUT_MS}ms`),
      );
    }, SOCKET_CONNECTION_TIMEOUT_MS);
  });

  try {
    await Promise.race([mock.connected, connectionTimeout]);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Submits the current login form using a connected mocked socket.io server.
 *
 * Precondition: `mock.setup()` must have been called and the socket must be connected.
 *
 * Postcondition: the page URL contains `left:character-list` and the
 * Angular SessionService holds the test session key.
 */
export async function submitLoginViaUI(page: Page, mock: SocketIOMock): Promise<void> {
  const loginResponse = {
    success: true,
    message: 'Login successful',
    sessionKey: TEST_SESSION_KEY,
    playerId: 'player-id-001',
  };

  mock.on('login', () => ({
    event: 'login-response',
    data: loginResponse,
  }));

  await page.locator('#playerName').fill(TEST_PLAYER);
  await page.locator('#password').fill(TEST_PASSWORD);

  // Prefer keyboard submit to avoid transient pointer interception from overlays.
  await page.locator('#password').press('Enter');

  // Deliver a deterministic login response even if the emit happened just
  // before socket.connected flipped true.
  mock.push('login-response', loginResponse);

  await expect(page).toHaveURL(/left:character-list/, { timeout: 15_000 });
}

/**
 * Opens the login route, waits for the mock connection, and submits the form.
 */
export async function loginViaUI(page: Page, mock: SocketIOMock): Promise<void> {
  await openLoginAndWaitForSocket(page, mock);
  await submitLoginViaUI(page, mock);
}
