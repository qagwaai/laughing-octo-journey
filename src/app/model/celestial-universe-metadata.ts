export type CelestialUniverseOrigin =
  | 'catalog'
  | 'hypothetical'
  | 'gameplay-exception'
  | 'unknown';

export type CelestialUniverseFieldDerivation =
  | 'observed'
  | 'estimated'
  | 'seeded'
  | 'authored'
  | 'unknown';

export interface CelestialUniverseFieldSource {
  field: string;
  derivation: CelestialUniverseFieldDerivation;
  reference: string | null;
  uncertainty?: string | null;
}

export interface CelestialUniverseProvenance {
  origin: CelestialUniverseOrigin;
  sourceReferences: string[];
  fieldSources: CelestialUniverseFieldSource[];
  rationale?: string | null;
}

export interface CelestialUniverseGeneration {
  generatorVersion: string;
  seedKey: string;
  sourceSha256: string;
}

export interface CelestialUniverseNaming {
  preferredName: string;
  aliases: string[];
  lane: 'protected' | 'systematic' | 'inherited' | 'narrative';
  language: string | null;
  motivation: string | null;
  policyVersion: string;
}

export interface CelestialUniverseLifecycle {
  status: 'active' | 'retired';
  retiredAt: string | null;
  reason: string | null;
}

export interface CelestialUniverseResourceProfile {
  materialItemTypes: string[];
  abundance: 'sparse' | 'moderate' | 'rich';
  accessibility: 'accessible' | 'difficult' | 'hazardous';
  policyVersion: string;
}

export interface CelestialUniversePopulation {
  id: string;
  kind: 'asteroid-belt' | 'trojan' | 'scattered-asteroids' | 'comet-reservoir';
  hostBodyId: string;
  abundance: 'sparse' | 'moderate' | 'rich';
  estimatedTotalCount: number | null;
  policyVersion: string;
}

export interface CelestialUniverseMetadata {
  schemaVersion: 'non-sol-universe-v1';
  provenance: CelestialUniverseProvenance;
  generation?: CelestialUniverseGeneration | null;
  naming?: CelestialUniverseNaming | null;
  lifecycle?: CelestialUniverseLifecycle | null;
  resourceProfile?: CelestialUniverseResourceProfile | null;
  population?: CelestialUniversePopulation | null;
}
