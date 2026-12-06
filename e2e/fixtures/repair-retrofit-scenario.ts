import { expect, type Page } from '@playwright/test';
import { TEST_PLAYER } from '../helpers/auth-helper';
import { GameShellPage } from '../page-objects/game-shell.page';
import { characterListResponse as buildCharacterListResponse } from './character-list-scenario';
import { gameJoinResponse } from './shared-session-bootstrap';
import { SocketIOMock } from './socket-mock';

const REPAIR_RETROFIT_CHARACTER_ID = 'char-repair-e2e';

export function registerRepairMockDefault(mock: SocketIOMock): void {
  configureRepairMock(mock, { usableShipSpatial: true });
}

export function configureRepairMock(mock: SocketIOMock, options: { usableShipSpatial: boolean }): void {
  mock.on('character-list-request', () => ({
    event: 'character-list-response',
    data: buildCharacterListResponse(
      [
        {
          id: REPAIR_RETROFIT_CHARACTER_ID,
          characterName: 'Repair Pilot',
          level: 3,
          missions: [{ missionId: 'first-target', status: 'active' }],
        },
      ],
      TEST_PLAYER,
      '',
    ),
  }));

  mock.on('game-join-request', gameJoinResponse);

  mock.on('ship-list-by-owner-request', () => ({
    event: 'ship-list-by-owner-response',
    data: {
      success: true,
      message: '',
      owner: {
        ownerType: 'player-character',
        playerId: 'player-1',
        characterId: REPAIR_RETROFIT_CHARACTER_ID,
        npcId: null,
        factionId: null,
      },
      ships: [
        {
          id: 'ship-repair-1',
          name: 'Repair Pod',
          model: 'Scavenger Pod',
          tier: 1,
          status: 'docked',
          inventory: [],
          spatial: {
            solarSystemId: 'sol',
            frame: 'barycentric',
            positionKm: options.usableShipSpatial ? { x: 100, y: 0, z: 0 } : { x: 0, y: 0, z: 0 },
            epochMs: 0,
          },
        },
      ],
    },
  }));
}

export async function openRepairRetrofitPage(page: Page, gameShell: GameShellPage): Promise<void> {
  await gameShell.openNav('Repair & Retrofit');
  await expect(page).toHaveURL(/left:repair-retrofit/, { timeout: 10_000 });
}
