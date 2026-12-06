import { expect, test } from '@playwright/test';
import { OPENING_STAGE_TIMINGS_MS } from '../../src/app/model/opening-sequence';
import { characterListResponse as buildCharacterListResponse } from '../fixtures/character-list-scenario';
import {
  configureLeaveGameSessionMock,
  LEAVE_GAME_CHARACTER_ID,
  setupLeaveGameSessionTest,
} from '../fixtures/leave-game-session-scenario';
import { SocketIOMock } from '../fixtures/socket-mock';
import { loginViaUI, TEST_PLAYER } from '../helpers/auth-helper';
import { CharacterListPage } from '../page-objects/character-list.page';
import { GameShellPage } from '../page-objects/game-shell.page';

/**
 * Regression guard for the "Leave this game session" navigation flow.
 *
 * Before the fix, clicking this button from ship-exterior-view caused a
 * NavigationError (NG0201: NgtStore not provided) that left both panes blank
 * and the URL unchanged. The fix routes primary to 'intro' instead of 'splash'
 * so the ngt-canvas is never required during the transition.
 */

test.describe('Leave game session — navigation regression', () => {
  test('navigates to character-list in left pane when leaving from game-main', async ({ page }) => {
    const characterListPage = new CharacterListPage(page);
    const { leaveButton } = await setupLeaveGameSessionTest(page);

    await leaveButton.click();

    // Left pane must show the character list — not blank, not login
    await expect(page).toHaveURL(/left:character-list/, { timeout: 10_000 });

    // Right outlet must be cleared
    expect(page.url()).not.toMatch(/right:/);

    // The character list page itself must be visible and functional
    await expect(characterListPage.heading).toBeVisible({ timeout: 5_000 });
  });

  test('navigates to character-list in left pane when leaving from ship-exterior-view + cold-boot-scan', async ({
    page,
  }) => {
    const mock = new SocketIOMock(page);
    const characterListPage = new CharacterListPage(page);
    const gameShell = new GameShellPage(page);

    await page.clock.install();
    await mock.setup();
    configureLeaveGameSessionMock(mock, 'available');

    // Log in first so the Angular app has an in-memory session
    await loginViaUI(page, mock);

    await gameShell.joinGame();
    await expect(page).toHaveURL(/left:opening-cold-boot/);
    await page.clock.fastForward(OPENING_STAGE_TIMINGS_MS.aiReveal);
    await expect(page.locator('.scan-action-button')).toBeEnabled();
    await page.clock.resume();
    await page.locator('.scan-action-button').click();
    await expect(page).toHaveURL(/ship-exterior-view\(left:game-main\/\/right:opening-cold-boot-scan\)/);
    await gameShell.openNav('Logout');

    // Wait for Angular to process the route and render the logout page in the left pane
    await expect(page.locator('button.character-list-link')).toBeVisible({ timeout: 15_000 });

    // Register a fresh handler for the character-list request that will follow navigation
    mock.on('character-list-request', () => ({
      event: 'character-list-response',
      data: buildCharacterListResponse(
        [
          {
            id: LEAVE_GAME_CHARACTER_ID,
            characterName: 'Navigator Yael',
            level: 4,
            missions: [],
          },
        ],
        TEST_PLAYER,
        '',
      ),
    }));

    await page.locator('button.character-list-link').click();

    // Both panes must render — URL changes and both stale routes are cleared
    await expect(page).toHaveURL(/left:character-list/, { timeout: 10_000 });
    expect(page.url()).not.toMatch(/right:/);
    expect(page.url()).not.toMatch(/ship-exterior-view/);

    // Character list page is visible — neither pane is blank
    await expect(characterListPage.heading).toBeVisible({ timeout: 5_000 });
    await expect(page.locator('app-character-list-page')).toBeVisible();
  });
});
