import type { Page } from '@playwright/test';
import { loginViaUI } from '../helpers/auth-helper';
import { CHARACTER_LIST_DEFAULT_SHIP } from './character-list-scenario';
import { registerMissionCharacterList, registerMissionShipListByOwner } from './mission-session-helpers';
import { SocketIOMock } from './socket-mock';

export async function setupMissionBoardTest(
  page: Page,
  characters: Array<{ id: string }>,
): Promise<{ mock: SocketIOMock }> {
  const mock = new SocketIOMock(page);
  await mock.setup();

  registerMissionCharacterList(mock, characters);
  if (characters[0]) {
    registerMissionShipListByOwner(mock, {
      characterId: characters[0].id,
      ships: [CHARACTER_LIST_DEFAULT_SHIP],
    });
  }

  await loginViaUI(page, mock);

  return { mock };
}
