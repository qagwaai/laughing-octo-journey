import { expect, type Locator, type Page } from '@playwright/test';
import { TEST_PLAYER } from '../helpers/auth-helper';
import { GameShellPage } from '../page-objects/game-shell.page';
import { ViewerPage } from '../page-objects/viewer.page';
import { CHARACTER_LIST_DEFAULT_SHIP } from './character-list-scenario';
import { SocketIOMock } from './socket-mock';
import {
  registerViewerCharacterList,
  registerViewerGameJoin,
  registerViewerShipListByOwner,
  registerViewerSolarSystemList,
} from './viewer-fixture-helpers';
import { loginAndJoinViewerSession } from './viewer-session-bootstrap';

const CHARACTER = {
  id: 'char-vw-controls-1',
  characterName: 'Control Probe',
  level: 2,
  missions: [{ missionId: 'first-target', status: 'completed' }],
};

const SOL_SUMMARY = {
  id: 'sol',
  displayName: 'Sol',
  source: 'curated',
  isMultiStar: false,
  starCount: 1,
  distanceParsec: 0,
  primaryStar: { hygId: '0', spectralClass: 'G2V', colorHex: '#fff5b6', luminositySolar: 1, massSolar: 1 },
};

const SOL_SYSTEM_RESPONSE = {
  success: true,
  message: 'ok',
  playerName: TEST_PLAYER,
  solarSystemId: 'sol',
  solarSystem: SOL_SUMMARY,
  stars: [
    {
      id: 'sun',
      bodyType: 'star',
      surfaceArchetype: 'star',
      state: 'unscanned',
      observability: { visibility: 'visible', scanState: 'unscanned' },
      displayName: 'Sol',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 0, y: 0, z: 0 }, epochMs: 0 },
      visualization: { colorHex: '#fff5b6' },
      spectralClass: 'G2V',
      luminositySolar: 1,
    },
  ],
  bodies: [
    {
      id: 'earth',
      bodyType: 'planet',
      surfaceArchetype: 'ocean',
      state: 'unscanned',
      observability: { visibility: 'visible', scanState: 'unscanned' },
      displayName: 'Earth',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 149_597_870, y: 0, z: 0 }, epochMs: 0 },
      visualization: { colorHex: '#3399ff' },
      physicalCatalog: { estimatedDiameterM: 12_742_000 },
      orbitalElements: {
        semiMajorAxisKm: 149_597_870,
        eccentricity: 0.0167,
        inclinationDeg: 0,
        longitudeOfAscendingNodeDeg: 0,
        argumentOfPeriapsisDeg: 102.9,
        meanAnomalyAtEpochDeg: 100.5,
        orbitalPeriodSec: 31_557_600,
        epoch: '2026-01-01T00:00:00.000Z',
      },
    },
    {
      id: 'mars',
      bodyType: 'planet',
      surfaceArchetype: 'rocky',
      state: 'unscanned',
      observability: { visibility: 'visible', scanState: 'unscanned' },
      displayName: 'Mars',
      spatial: { solarSystemId: 'sol', frame: 'barycentric', positionKm: { x: 227_923_661, y: 0, z: 0 }, epochMs: 0 },
      visualization: { colorHex: '#c1440e' },
      physicalCatalog: { estimatedDiameterM: 6_792_000 },
    },
  ],
};

export async function setupViewer(page: Page): Promise<void> {
  const mock = new SocketIOMock(page);
  const gameShell = new GameShellPage(page);
  const viewerPage = new ViewerPage(page);
  await mock.setup();

  registerViewerCharacterList(mock, { characters: [CHARACTER] });

  registerViewerGameJoin(mock);
  registerViewerShipListByOwner(mock, {
    characterId: CHARACTER.id,
    ships: [CHARACTER_LIST_DEFAULT_SHIP],
  });
  registerViewerSolarSystemList(mock, {
    solarSystems: [SOL_SUMMARY],
    message: 'ok',
  });

  mock.on('solar-system-get-request', () => ({
    event: 'solar-system-get-response',
    data: SOL_SYSTEM_RESPONSE,
  }));

  await loginAndJoinViewerSession({ page, mock, gameShell });

  const viewerButton = gameShell.navButton('Viewer');
  await expect(viewerButton).toBeVisible({ timeout: 10_000 });
  await gameShell.openViewer();

  await viewerPage.selectSystem('Sol');
  await expect(page).toHaveURL(/left:solar-system-details/);
  await expect(page).toHaveURL(/right:viewer-scene/);
  await expect(viewerPage.sceneCanvas).toBeVisible({ timeout: 10_000 });
  await viewerPage.switchToDistanceView();
}

export async function getCanvasFrameSignature(canvas: Locator): Promise<string> {
  const image = await canvas.screenshot();
  return image.toString('base64');
}
