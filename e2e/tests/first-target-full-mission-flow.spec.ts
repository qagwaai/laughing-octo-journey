import { expect, test } from '@playwright/test';
import {
  FIRST_TARGET_MISSION_ID,
  setupFirstTargetFlowTest,
  TEST_CHARACTER_ID,
} from '../fixtures/first-target-full-mission-flow-scenario';
import { TEST_PLAYER } from '../helpers/auth-helper';
import { dispatchClick, dispatchClickUntilUrl } from '../helpers/dispatch-click';

test.describe('First Target Mission Flow', () => {
  test('validates all first-target mission gate steps in order', async ({ page }) => {
    const { celestialBodyUpsertRequests, launchItemRequests, gameShell } = await setupFirstTargetFlowTest(page, {
      includeIronInShipInventory: true,
    });
    await expect(page).toHaveURL(/left:game-main/, { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'TARGET IRON' })).toBeVisible({ timeout: 15_000 });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: { getMissionGateState?: () => unknown };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return typeof api?.getMissionGateState === 'function';
        }),
      )
      .toBe(true);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getMissionGateState?: () => unknown;
                  getAsteroidSamples?: () => unknown[];
                };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return typeof api?.getMissionGateState === 'function' && (api?.getAsteroidSamples?.().length ?? 0) > 0;
        }),
      )
      .toBe(true);

    const initialGate = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: {
              getMissionGateState: () => {
                steps: Array<{ key: string; status: string }>;
              };
            };
          }
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getMissionGateState();
    });

    expect(initialGate.steps.find((step) => step.key === 'identify_iron_asteroid')?.status).toBe('active');
    expect(initialGate.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status).toBe('locked');
    expect(initialGate.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status).toBe('locked');
    expect(initialGate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status).toBe('locked');

    const ironSampleId = await page.evaluate(() => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: {
              getAsteroidSamples: () => Array<{ id: string; revealedMaterial?: { material?: string } | null }>;
            };
          };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      return api!.getAsteroidSamples().find((sample) => sample.revealedMaterial?.material === 'Iron')?.id ?? null;
    });

    expect(ironSampleId).not.toBeNull();

    await page.evaluate((sampleId) => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: { forceCompleteIronScan: (id?: string) => unknown };
          };
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      api!.forceCompleteIronScan(sampleId ?? undefined);
    }, ironSampleId);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getMissionGateState: () => {
                    steps: Array<{ key: string; status: string }>;
                  };
                };
              }
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          return {
            identify: gate.steps.find((step) => step.key === 'identify_iron_asteroid')?.status,
            neutralize: gate.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status,
          };
        }),
      )
      .toEqual({ identify: 'completed', neutralize: 'active' });

    await page.evaluate((sampleId) => {
      const api = (
        window as Window & {
          __shipExteriorBareSceneTestUtils?: {
            legacy?: {
              forceTargetAsteroid: (id: string) => boolean;
              launchFromHotkey: (hotkey: 1 | 2 | 3 | 4 | 5) => void;
            };
          }
        }
      ).__shipExteriorBareSceneTestUtils?.legacy;
      if (sampleId && api?.forceTargetAsteroid(sampleId)) {
        api.launchFromHotkey(1);
      }
    }, ironSampleId);

    await expect.poll(() => launchItemRequests.length).toBeGreaterThan(0);
    expect(launchItemRequests[0]?.targetCelestialBodyId).toBe(ironSampleId);
    expect(celestialBodyUpsertRequests).toHaveLength(0);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getMissionGateState: () => {
                    steps: Array<{ key: string; status: string }>;
                  };
                };
              }
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          return {
            neutralize: gate.steps.find((step) => step.key === 'neutralize_identified_asteroid')?.status,
            manufacture: gate.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status,
          };
        }),
      )
      .toEqual({ neutralize: 'completed', manufacture: 'active' });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getActiveShipInventoryItemTypes?: () => string[];
                };
              }
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          return api?.getActiveShipInventoryItemTypes?.() ?? [];
        }),
      )
      .toContain('iron');

    await gameShell.openNav('Fabrication Lab', /left:fabrication-lab/);
    await expect(page).toHaveURL(/left:fabrication-lab/);
    await dispatchClickUntilUrl(page, page.getByRole('button', { name: 'View Print Queue' }), /right:print-queue/);
    await expect(page).toHaveURL(/right:print-queue/);

    const printHullPatchKitButton = page.getByRole('button', { name: 'Print Hull Patch Kit' });
    await expect(printHullPatchKitButton).toBeVisible();
    await expect(printHullPatchKitButton).toBeEnabled();
    await dispatchClick(printHullPatchKitButton);
    await expect(page.locator('.status-line--success')).toContainText('queued for printing');

    const finishPrintButton = page.getByRole('button', { name: 'Finish (dev)' });
    await expect(finishPrintButton).toBeVisible();
    await dispatchClick(finishPrintButton);
    await expect(page.getByText('Hull Patch Kit print complete', { exact: false })).toBeVisible({ timeout: 10000 });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getMissionGateState: () => {
                    steps: Array<{ key: string; status: string }>;
                  };
                };
              }
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          const gate = api!.getMissionGateState();
          return {
            manufacture: gate.steps.find((step) => step.key === 'manufacture_hull_patch_kit')?.status,
            repair: gate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status,
          };
        }),
      )
      .toEqual({ manufacture: 'completed', repair: 'active' });

    await gameShell.openNav('Repair & Retrofit', /left:repair-retrofit/);
    await expect(page).toHaveURL(/left:repair-retrofit/);
    const guidanceOverlay = page.locator('.left-pane-mission-guidance-overlay');
    if (await guidanceOverlay.isVisible().catch(() => false)) {
      await dispatchClick(guidanceOverlay.locator('button.overlay-dismiss'));
    }
    await dispatchClickUntilUrl(page, page.getByRole('button', { name: 'View details' }), /right:repair-retrofit-items/);
    await expect(page).toHaveURL(/right:repair-retrofit-items/);

    const repairShipButton = page.getByRole('button', { name: 'Fully Repair Ship' });
    await expect(repairShipButton).toBeVisible();
    await expect(repairShipButton).toBeEnabled();
    await dispatchClick(repairShipButton);

    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const api = (
              window as Window & {
                __shipExteriorBareSceneTestUtils?: {
                  legacy?: {
                    getMissionGateState: () => {
                      steps: Array<{ key: string; status: string }>;
                      activeObjectiveText: string;
                    };
                  };
                };
              }
            ).__shipExteriorBareSceneTestUtils?.legacy;
            const gate = api!.getMissionGateState();
            return {
              allCompleted: Boolean(gate?.steps.every((step) => step.status === 'completed')),
              hasCompletionObjective: Boolean(gate?.activeObjectiveText.includes('Mission objectives complete')),
              hasDebrisObjective: Boolean(gate?.activeObjectiveText.includes('collect the floating debris')),
            };
          }),
        { timeout: 30_000 },
      )
      .toEqual({ allCompleted: true, hasCompletionObjective: true, hasDebrisObjective: false });
    await expect(page.locator('.ship-exterior-bare-scene__objective')).toContainText(
      'Target the unidentified mining ship in Sol and scan it within sensor range',
    );
  });

  test('normalizes legacy 3-step persisted gate into active repair step', async ({ page }) => {
    const { gameShell, missionUpsertRequests } = await setupFirstTargetFlowTest(page, { autoJoin: false });

    await page.evaluate(
      ({ missionId, characterId, playerName, shipId }) => {
        window.localStorage.setItem(
          `ship-exterior-mission-state::${missionId}::${playerName}::${characterId}::${shipId}`,
          JSON.stringify({
            missionId,
            characterId,
            activeObjectiveText: 'Mission objectives complete. Await further directives.',
            updatedAt: '2026-05-01T00:00:00.000Z',
            steps: [
              { key: 'identify_iron_asteroid', status: 'completed' },
              { key: 'neutralize_identified_asteroid', status: 'completed' },
              { key: 'manufacture_hull_patch_kit', status: 'completed' },
            ],
          }),
        );
      },
      {
        missionId: FIRST_TARGET_MISSION_ID,
        characterId: TEST_CHARACTER_ID,
        playerName: TEST_PLAYER,
        shipId: 'ship-1',
      },
    );

    await gameShell.joinGame('Join Game in Progress');
    await expect(page).toHaveURL(/left:game-main/, { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'TARGET IRON' })).toBeVisible({ timeout: 15_000 });

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const api = (
            window as Window & {
              __shipExteriorBareSceneTestUtils?: {
                legacy?: {
                  getMissionGateState: () => {
                    steps: Array<{ key: string; status: string }>;
                    activeObjectiveText: string;
                  };
                };
              };
            }
          ).__shipExteriorBareSceneTestUtils?.legacy;
          if (!api?.getMissionGateState) {
            return { repair: '', objective: '' };
          }
          const gate = api!.getMissionGateState();
          return {
            repair: gate.steps.find((step) => step.key === 'repair_scavenger_pod')?.status,
            objective: gate.activeObjectiveText,
          };
        }),
      )
      .toEqual({
        repair: 'active',
        objective: 'Objective unlocked: Repair the Scavenger Pod at the Repair & Retrofit station.',
      });

    expect(missionUpsertRequests.some((request) => request.status === 'completed')).toBe(false);
  });

  test('keeps First Target open when Forge requires a saved repair, then retries without another kit', async ({
    page,
  }) => {
    const { mock, gameShell } = await setupFirstTargetFlowTest(page, { autoJoin: false, includeHullPatchKit: true });
    const completions: string[] = [];
    const shipUpserts: unknown[] = [];
    const kitDestroys: unknown[] = [];
    const accepted = () => completions.at(-1) === 'accepted';
    const actor = { playerName: TEST_PLAYER, characterId: TEST_CHARACTER_ID };

    mock.on('mission-upsert-request', (request) => {
      const { status } = request as { status?: string };
      if (status !== 'completed') {
        return { event: 'mission-upsert-response', data: { ...actor, success: true, message: '' } };
      }
      completions.push(completions.length === 0 ? 'repair-required' : 'accepted');
      return {
        event: 'mission-upsert-response',
        data: accepted()
          ? { ...actor, success: true, message: '', mission: { missionId: FIRST_TARGET_MISSION_ID, status: 'completed' } }
          : { ...actor, success: false, reason: 'repair-required',
              message: 'Repair the Scavenger Pod before completing First Target' },
      };
    });
    mock.on('list-missions-request', () => ({
      event: 'list-missions-response',
      data: {
        ...actor, success: true, message: '',
        missions: [
          { missionId: FIRST_TARGET_MISSION_ID, status: accepted() ? 'completed' : 'active' },
          ...(accepted() ? [{ missionId: 'jax-first-call', status: 'active' }] : []),
        ],
        ...(accepted() && {
          firstCall: { assigneeCharacterId: TEST_CHARACTER_ID, encounterId: 'encounter-7', objective: 'scan' },
        }),
      },
    }));
    mock.on('ship-upsert-request', (request) => {
      shipUpserts.push(request);
      const { ship } = request as { ship?: Record<string, unknown> };
      return { event: 'ship-upsert-response', data: { ...actor, success: true, message: '', ship: ship ?? {} } };
    });
    mock.on('item-upsert-request', (request) => {
      const { item } = request as { item?: { id?: string; state?: string } };
      if (item?.state === 'destroyed') kitDestroys.push(request);
      return { event: 'item-upsert-response', data: { success: true, message: '', item: { ...item } } };
    });

    await page.evaluate(
      ({ missionId, characterId, playerName, shipId }) => {
        const completed = { status: 'completed', completedAt: '2026-05-01T00:00:00.000Z' };
        window.localStorage.setItem(
          `ship-exterior-mission-state::${missionId}::${playerName}::${characterId}::${shipId}`,
          JSON.stringify({
            missionId,
            characterId,
            activeObjectiveText: 'Objective unlocked: Repair the Scavenger Pod at the Repair & Retrofit station.',
            updatedAt: '2026-05-01T00:00:00.000Z',
            steps: [
              { key: 'identify_iron_asteroid', ...completed },
              { key: 'neutralize_identified_asteroid', ...completed },
              { key: 'manufacture_hull_patch_kit', ...completed },
              { key: 'repair_scavenger_pod', status: 'active' },
            ],
          }),
        );
      },
      { missionId: FIRST_TARGET_MISSION_ID, characterId: TEST_CHARACTER_ID, playerName: TEST_PLAYER, shipId: 'ship-1' },
    );

    await gameShell.joinGame('Join Game in Progress');
    await expect(page.getByRole('button', { name: 'TARGET IRON' })).toBeVisible({ timeout: 15_000 });
    const gate = () =>
      page.evaluate(() => {
        const api = (
          window as Window & {
            __shipExteriorBareSceneTestUtils?: {
              legacy?: { getMissionGateState?: () => { steps: Array<{ key: string; status: string }> } };
            };
          }
        ).__shipExteriorBareSceneTestUtils?.legacy;
        return api?.getMissionGateState?.()?.steps.find((step) => step.key === 'repair_scavenger_pod')?.status ?? null;
      });
    await expect.poll(gate).toBe('active');

    await gameShell.openNav('Repair & Retrofit', /left:repair-retrofit/);
    const guidanceOverlay = page.locator('.left-pane-mission-guidance-overlay');
    if (await guidanceOverlay.isVisible().catch(() => false)) {
      await dispatchClick(guidanceOverlay.locator('button.overlay-dismiss'));
    }
    await dispatchClickUntilUrl(page, page.getByRole('button', { name: 'View details' }), /right:repair-retrofit-items/);
    const repairShipButton = page.getByRole('button', { name: 'Fully Repair Ship' });
    await expect(repairShipButton).toBeEnabled();
    await dispatchClick(repairShipButton);

    const repairRequired = page.getByTestId('mission-repair-required');
    await expect(repairRequired).toContainText('the Scavenger Pod repair has not been saved');
    await expect.poll(gate).toBe('active');
    await expect(page.locator('.ship-exterior-bare-scene__objective')).not.toContainText(
      'Target the unidentified mining ship',
    );
    expect(completions).toEqual(['repair-required']);

    await dispatchClick(page.getByRole('button', { name: 'Retry mission completion' }));
    await expect(repairRequired).toHaveCount(0);
    await expect.poll(gate).toBe('completed');
    await expect(page.locator('.ship-exterior-bare-scene__objective')).toContainText(
      'Target the unidentified mining ship in Sol and scan it within sensor range',
    );
    expect(completions).toEqual(['repair-required', 'accepted']);
    expect(shipUpserts).toHaveLength(1);
    expect(kitDestroys).toHaveLength(1);
  });

  test('shows Hull Patch Kit print button from Fabrication Lab print queue when iron exists in inventory', async ({
    page,
  }) => {
    const { gameShell } = await setupFirstTargetFlowTest(page, { includeIronInShipInventory: true });
    await expect(page).toHaveURL(/left:game-main/, { timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'TARGET IRON' })).toBeVisible({ timeout: 15_000 });

    await dispatchClickUntilUrl(page, page.locator('button[aria-label="Fabrication Lab"]'), /left:fabrication-lab/);
    await expect(page).toHaveURL(/left:fabrication-lab/);

    await dispatchClickUntilUrl(page, page.getByRole('button', { name: 'View Print Queue' }), /right:print-queue/);
    await expect(page).toHaveURL(/right:print-queue/);

    const printHullPatchKitButton = page.getByRole('button', { name: /Print Hull Patch Kit/i });
    await expect(printHullPatchKitButton).toBeVisible();
    await expect(printHullPatchKitButton).toBeEnabled();
  });
});
