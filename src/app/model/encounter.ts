import type { ShipSummary } from './ship-list';
import type { SpatialState } from './spatial';

export interface ShipEncounter {
  encounterId: string;
  shipId: string;
  ownerType: 'npc-friendly';
  label: string;
  model: string;
  tier: number;
  spatial: SpatialState;
  distanceKm: number | null;
  broadcast: {
    shipName: string;
    homePort: string;
    destination: string;
    npcId: string;
    captainName: string;
  } | null;
  saved: boolean;
}

export type DiscoveryRequest =
  | { operation: 'encounter-list' }
  | { operation: 'target-scan'; targetType: 'ship' | 'asteroid'; targetId: string }
  | { operation: 'contact-add'; encounterId: string; npcId: string };

export function encounterShip(encounter: ShipEncounter): ShipSummary {
  return {
    id: encounter.shipId,
    name: encounter.broadcast?.shipName ?? encounter.label,
    model: encounter.model,
    tier: encounter.tier,
    spatial: encounter.spatial,
  };
}
