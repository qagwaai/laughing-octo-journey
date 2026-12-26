import { TestBed } from '@angular/core/testing';
import type { ShipExteriorMissionGateState } from '../mission/ship-exterior-mission';
import { MissionProgressSyncService } from './mission-progress-sync.service';
import { MissionProgressFacade } from './mission-progression-facade.service';
import { SessionService } from './session.service';
import { ShipExteriorMissionStateService } from './ship-exterior-mission-state.service';

const context = {
  missionId: 'first-target',
  playerName: 'Pioneer',
  characterId: 'char-1',
  shipId: 'char-1-ship-1',
  sessionKey: 'session-1',
};

function gateStateBeforeRepair(): ShipExteriorMissionGateState {
  const completed = { status: 'completed' as const, completedAt: '2026-12-22T00:00:00.000Z' };
  return {
    missionId: 'first-target',
    characterId: 'char-1',
    activeObjectiveText: 'Objective unlocked: Repair the Scavenger Pod at the Repair & Retrofit station.',
    updatedAt: '2026-12-22T00:00:00.000Z',
    steps: [
      { key: 'identify_iron_asteroid', ...completed },
      { key: 'neutralize_identified_asteroid', ...completed },
      { key: 'manufacture_hull_patch_kit', ...completed },
      { key: 'repair_scavenger_pod', status: 'active' },
    ],
  };
}

describe('MissionProgressFacade repair-required handling', () => {
  let stored: ShipExteriorMissionGateState | null;
  let syncGateState: ReturnType<typeof vi.fn>;
  let facade: MissionProgressFacade;

  const repairStatus = () => stored?.steps.find((step) => step.key === 'repair_scavenger_pod')?.status;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    stored = gateStateBeforeRepair();
    syncGateState = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        MissionProgressFacade,
        {
          provide: ShipExteriorMissionStateService,
          useValue: {
            loadState: () => stored,
            saveState: (_: unknown, next: ShipExteriorMissionGateState) => (stored = next),
          },
        },
        { provide: MissionProgressSyncService, useValue: { syncGateState } },
        { provide: SessionService, useValue: { getSessionKey: () => 'session-1' } },
      ],
    });
    facade = TestBed.inject(MissionProgressFacade);
  });

  it('reopens the repair step and publishes it when Forge requires a persisted repair', async () => {
    const published: ShipExteriorMissionGateState[] = [];
    facade.registerPublisher(context, (state) => published.push(state));
    syncGateState.mockResolvedValue('repair-required');

    facade.advanceRepair(context, 'ship');
    expect(syncGateState).toHaveBeenCalledOnce();
    expect(syncGateState.mock.calls[0][0].gateState.steps.every((step: { status: string }) => step.status === 'completed'))
      .toBe(true);
    await settle();

    expect(repairStatus()).toBe('active');
    expect(stored?.activeObjectiveText).toContain('Repair the Scavenger Pod');
    expect(published.at(-1)?.steps.at(-1)).toEqual({ key: 'repair_scavenger_pod', status: 'active' });
    expect(facade.isRepairRequired('first-target', 'char-1')).toBe(true);
    expect(facade.isRepairRequired('first-target', 'char-2')).toBe(false);
  });

  it('completes and clears the notice once a retried completion is accepted', async () => {
    syncGateState.mockResolvedValueOnce('repair-required').mockResolvedValueOnce('updated');

    facade.advanceRepair(context, 'ship');
    await settle();
    facade.advanceRepair(context, 'ship');
    await settle();

    expect(syncGateState).toHaveBeenCalledTimes(2);
    expect(repairStatus()).toBe('completed');
    expect(facade.isRepairRequired('first-target', 'char-1')).toBe(false);
  });

  it('keeps local completion and no notice for other failures', async () => {
    syncGateState.mockResolvedValue('update-failed');

    facade.advanceRepair(context, 'ship');
    await settle();

    expect(repairStatus()).toBe('completed');
    expect(facade.isRepairRequired('first-target', 'char-1')).toBe(false);
  });
});
