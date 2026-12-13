import { AsteroidMaterialProfile } from './asteroid-materials';
import type { CatalogIdentity } from './catalog-identity';
import type { CelestialUniverseMetadata } from './celestial-universe-metadata';
import type { CanonicalBodyType, SurfaceArchetype } from './celestial-classification';
import type { PagedListResponseMetadata } from './paged-list';
import type {
  CanonicalViewerBodyOrbitalElements,
  ViewerBodyDiscovery,
  ViewerBodyPhysicalCatalog,
  ViewerBodyRings,
  ViewerBodyVisualization,
} from './solar-system-get';
import { MotionState, ObservabilityState, PhysicalState, SpatialState } from './spatial';
import { Triple } from './triple';

export const CELESTIAL_BODY_LIST_REQUEST_EVENT = 'celestial-body-list-request';
export const CELESTIAL_BODY_LIST_RESPONSE_EVENT = 'celestial-body-list-response';

export interface CelestialBodyListRequestIdentity {
  operation: string;
  entityType: string;
  containerId: string;
}

export interface CelestialBodyListRequest {
  playerName: string;
  sessionKey: string;
  correlationId?: string;
  correlationSource?: string;
  requestIdentity?: CelestialBodyListRequestIdentity;
  solarSystemId: string;
  /** Radius-query point; omit together with `distanceKm` for whole-system listing. */
  positionKm?: Triple;
  distanceKm?: number;
  offset?: number;
  limit?: number;
  states?: Array<'unscanned' | 'active' | 'destroyed'>;
  createdByCharacterId?: string;
  missionId?: string;
}

export interface CelestialBodyListItem {
  id: string;
  bodyType: CanonicalBodyType;
  surfaceArchetype: SurfaceArchetype;
  catalogId: string;
  sourceScanId: string;
  createdByCharacterId: string;
  meshProfileKey?: string | null;
  missionId: string | null;
  missionInstanceId: string | null;
  createdAt: string;
  updatedAt: string;
  spatial: SpatialState;
  motion?: MotionState;
  physical?: PhysicalState | null;
  physicalCatalog?: ViewerBodyPhysicalCatalog | null;
  atmosphere?: {
    hasAtmosphere: boolean;
    surfacePressurePa?: number | null;
    primaryComponents?: string[];
  } | null;
  discovery?: ViewerBodyDiscovery | null;
  magnitudes?: {
    absoluteMagnitudeH?: number | null;
    apparentMagnitudeMin?: number | null;
    apparentMagnitudeMax?: number | null;
  } | null;
  hygId?: string | null;
  isCatalogBody?: boolean;
  catalogIdentity?: CatalogIdentity | null;
  universeMetadata?: CelestialUniverseMetadata | null;
  orbitalElements?: CanonicalViewerBodyOrbitalElements | null;
  visualization?: ViewerBodyVisualization | null;
  spectralClass?: string | null;
  luminositySolar?: number | null;
  parentBodyId?: string | null;
  planetType?: string | null;
  composition?: AsteroidMaterialProfile | null;
  observability: ObservabilityState;
  state: 'unscanned' | 'active' | 'destroyed';
  destroyedAt: string | null;
  destroyedReason: string | null;
  debrisSeed: number | null;
  debris: Array<{
    material: string;
    rarity: 'Common' | 'Uncommon' | 'Rare' | 'Exotic';
    quantity: number;
    itemType: string;
  }>;
  /** Computed distance from the search origin, in kilometres. */
  distanceKm?: number;
  catalogSource?: string | null;
  catalogIds?: Record<string, string> | null;
  catalogName?: string | null;
  approximateFields?: string[];
  rings?: ViewerBodyRings | null;
  status?: string;
  controversial?: boolean;
  circumbinary?: boolean;
  circumbinaryStarIds?: string[];
  systemRole?: string | null;
}

export interface CelestialBodyListResponse extends PagedListResponseMetadata {
  success: boolean;
  message: string;
  correlationId: string;
  requestIdentity: CelestialBodyListRequestIdentity;
  playerName?: string;
  solarSystemId?: string;
  positionKm?: Triple;
  distanceKm?: number;
  celestialBodies: CelestialBodyListItem[];
}
