import {
  type CelestialBodyListItem,
  type CelestialBodyListRequest,
  type CelestialBodyListResponse,
} from '../../model/celestial-body-list';
import { DEFAULT_SOLAR_SYSTEM_ID } from '../../model/celestial-body-upsert';
import { DEFAULT_CLUSTER_SPREAD_KM } from '../../model/math/celestial-body-location';
import type { Triple } from '../../model/shared/triple';
import type { ShipListByOwnerRequest, ShipListByOwnerResponse } from '../../model/ship-list-by-owner';
import { appLogger } from '../../services/logger';
import { fetchAllPages, type FetchAllPagesOutcome } from '../../services/paged-list-traversal';
import { SessionService } from '../../services/session.service';
import { ShipExteriorSocketService } from '../../services/ship-exterior-socket.service';
import { type ShipExteriorColdBootAsteroidSeedIntent } from './ship-exterior-cold-boot-asteroid-seed';

/**
 * The ship exterior needs every nearby body within a short loading window, so it walks
 * up to 50 pages of 500 (25,000 bodies) before rendering a partial set with a warning.
 */
export const SHIP_EXTERIOR_CELESTIAL_BODY_MAX_PAGES = 50;

interface ShipExteriorBootstrapControllerDeps {
  missionId: string;
  sessionService: SessionService;
  socketService: ShipExteriorSocketService;
  getPlayerName: () => string;
  getCharacterId: () => string | null;
  getPreferredShipId: () => string | null;
  getLaunchSeedHint: () => number | null;
  updateTargetingCapabilityFromShipList: (ships: ShipListByOwnerResponse['ships']) => void;
  emitColdBootAsteroidSeedIntent: (intent: ShipExteriorColdBootAsteroidSeedIntent) => void;
  /** Sensor-array detection range, in km, for the currently active ship. */
  getDetectionRangeKm: () => number;
  /** Receives mission-agnostic local bodies resolved around the active ship. */
  emitLocalCelestialBodies: (result: ShipExteriorLocalBodiesResult) => void;
}

/**
 * Outcome of a mission-agnostic proximity sweep for celestial bodies near the
 * active ship. `bodies` is exactly what the backend returned - the scene never
 * fabricates contacts to pad an empty result.
 */
export interface ShipExteriorLocalBodiesResult {
  status: 'loaded' | 'empty' | 'unavailable';
  bodies: CelestialBodyListItem[];
  center: Triple | null;
  detectionRangeKm: number;
}

/**
 * Owns the ship-exterior asteroid bootstrap flow for both the new and resume
 * paths. The controller manages the socket subscriptions and emits explicit
 * seed intents when a cold-boot asteroid refresh is needed.
 */
export class ShipExteriorBootstrapController {
  private unsubscribeShipListResponse?: () => void;
  private unsubscribeCelestialBodyListResponse?: () => void;
  private unsubscribeLocalCelestialBodyListResponse?: () => void;
  /**
   * Signature of the local-bodies sweep currently awaiting a response.
   *
   * The scene triggers a sweep from both bootstrap and the active-ship effect, which can
   * fire in the same tick. Two concurrent requests would each attach their own correlated
   * listener, and every listener drops the other's response as unmatched - surfacing a
   * contract variance warning. Identical in-flight sweeps are therefore coalesced.
   */
  private pendingLocalSweepSignature: string | null = null;
  private fieldRequestGeneration = 0;

  constructor(private readonly deps: ShipExteriorBootstrapControllerDeps) {}

  /**
   * Hydrates the scene with whatever celestial bodies the backend reports near the
   * active ship.
   *
   * Unlike {@link seedAsteroidsForInProgressMission}, this sweep is deliberately
   * mission-agnostic and owner-agnostic: it omits `missionId` and
   * `createdByCharacterId` so the pilot sees the real neighborhood rather than the
   * leftovers of one mission. The search radius is driven by the active ship's
   * sensor array tier.
   */
  loadLocalCelestialBodies(centerOverrideKm?: Triple | null): void {
    const playerName = this.deps.getPlayerName().trim();
    const sessionKey = this.deps.sessionService.getSessionKey()?.trim() ?? '';
    const characterId = this.deps.getCharacterId()?.trim() ?? '';
    const shipId = this.deps.getPreferredShipId()?.trim() ?? '';
    const detectionRangeKm = this.deps.getDetectionRangeKm();

    const resolveCenter = (): Triple | null => {
      if (centerOverrideKm) {
        return centerOverrideKm;
      }
      return this.deps.sessionService.activeShip()?.spatial?.positionKm ?? null;
    };

    const center = resolveCenter();
    if (!playerName || !sessionKey || !center || detectionRangeKm <= 0) {
      this.fieldRequestGeneration += 1;
      this.unsubscribeShipListResponse?.();
      this.unsubscribeCelestialBodyListResponse?.();
      this.unsubscribeLocalCelestialBodyListResponse?.();
      this.pendingLocalSweepSignature = null;
      this.deps.emitLocalCelestialBodies({
        status: 'unavailable',
        bodies: [],
        center: center ?? null,
        detectionRangeKm,
      });
      appLogger.warn('ShipExterior local bodies sweep skipped: missing identity, position or scanner.', {
        detectionRangeKm,
        hasPlayerName: !!playerName,
        hasSessionKey: !!sessionKey,
        hasCenter: !!center,
      });
      return;
    }

    const solarSystemId =
      this.deps.sessionService.activeShip()?.spatial?.solarSystemId?.trim() || DEFAULT_SOLAR_SYSTEM_ID;

    const sweepSignature = `${playerName}|${characterId}|${shipId}|${solarSystemId}|${center.x},${center.y},${center.z}|${detectionRangeKm}`;
    if (this.pendingLocalSweepSignature === sweepSignature) {
      return;
    }

    const generation = ++this.fieldRequestGeneration;
    this.unsubscribeShipListResponse?.();
    this.unsubscribeCelestialBodyListResponse?.();
    this.unsubscribeLocalCelestialBodyListResponse?.();
    this.pendingLocalSweepSignature = sweepSignature;

    const request: CelestialBodyListRequest = {
      playerName,
      sessionKey,
      solarSystemId,
      positionKm: center,
      distanceKm: detectionRangeKm,
      states: ['unscanned', 'active'],
    };

    this.unsubscribeLocalCelestialBodyListResponse = this.fetchAllCelestialBodies(
      request,
      'ship-exterior.local-sweep',
      (outcome) => {
        if (generation !== this.fieldRequestGeneration) return;
        this.pendingLocalSweepSignature = null;
        this.unsubscribeLocalCelestialBodyListResponse = undefined;
        if (
          this.deps.getPlayerName().trim() !== playerName ||
          (this.deps.getCharacterId()?.trim() ?? '') !== characterId ||
          (this.deps.getPreferredShipId()?.trim() ?? '') !== shipId ||
          (this.deps.sessionService.getSessionKey()?.trim() ?? '') !== sessionKey
        ) return;

        if (outcome.status === 'failed') {
          this.deps.emitLocalCelestialBodies({
            status: 'unavailable',
            bodies: [],
            center,
            detectionRangeKm,
          });
          appLogger.warn('ShipExterior local bodies sweep failed.', outcome.message);
          return;
        }

        // A partial sweep (page cap or a later page failing) still renders what loaded;
        // fetchAllPages has already logged the warning.
        const bodies = outcome.items.filter((body) => body.state !== 'destroyed');
        this.deps.emitLocalCelestialBodies({
          status: bodies.length > 0 ? 'loaded' : 'empty',
          bodies,
          center,
          detectionRangeKm,
        });
      },
    );
  }

  private fetchAllCelestialBodies(
    request: CelestialBodyListRequest,
    label: string,
    onDone: (outcome: FetchAllPagesOutcome<CelestialBodyListItem>) => void,
  ): () => void {
    return fetchAllPages<CelestialBodyListRequest, CelestialBodyListResponse, CelestialBodyListItem>(
      (pageRequest, onResponse) => this.deps.socketService.listCelestialBodies(pageRequest, onResponse),
      request,
      {
        label,
        readItems: (response) => response.celestialBodies,
        getId: (body) => body.id,
        maxPages: SHIP_EXTERIOR_CELESTIAL_BODY_MAX_PAGES,
      },
      onDone,
    );
  }

  private normalizeShipId(value: string | undefined | null): string {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
  }

  private resolvePreferredShip(
    ships: ShipListByOwnerResponse['ships'],
  ): NonNullable<ShipListByOwnerResponse['ships']>[number] | undefined {
    const candidates = ships ?? [];
    if (candidates.length === 0) {
      return undefined;
    }

    const preferredShipId = this.normalizeShipId(this.deps.getPreferredShipId());
    if (!preferredShipId) {
      return candidates[0];
    }

    return candidates.find((ship) => this.normalizeShipId(ship.id) === preferredShipId);
  }

  seedAsteroidsForInProgressMission(): void {
    const generation = ++this.fieldRequestGeneration;
    this.unsubscribeCelestialBodyListResponse?.();
    this.unsubscribeLocalCelestialBodyListResponse?.();
    this.pendingLocalSweepSignature = null;
    const playerName = this.deps.getPlayerName().trim();
    const characterId = this.deps.getCharacterId()?.trim() ?? '';
    const sessionKey = this.deps.sessionService.getSessionKey()?.trim() ?? '';
    const shipId = this.deps.getPreferredShipId()?.trim() ?? '';
    const isCurrent = () =>
      generation === this.fieldRequestGeneration &&
      this.deps.getPlayerName().trim() === playerName &&
      (this.deps.getCharacterId()?.trim() ?? '') === characterId &&
      (this.deps.getPreferredShipId()?.trim() ?? '') === shipId &&
      (this.deps.sessionService.getSessionKey()?.trim() ?? '') === sessionKey;

    if (this.deps.getDetectionRangeKm() <= 0) {
      this.unsubscribeShipListResponse?.();
      this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center: null, detectionRangeKm: 0 });
      appLogger.warn('ColdBootScan cannot scan without a working Sensor Array.');
      return;
    }
    if (!playerName || !characterId || !sessionKey) {
      this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center: null, detectionRangeKm: 40 });
      appLogger.warn('ColdBootScan cannot load the field without session and character identity.');
      return;
    }

    this.unsubscribeShipListResponse?.();
    const shipRequest: ShipListByOwnerRequest = {
      playerName,
      sessionKey,
      owner: {
        ownerType: 'player-character',
        characterId,
      },
    };
    this.unsubscribeShipListResponse = this.deps.socketService.listShipsByOwner(
      shipRequest,
      (shipResponse: ShipListByOwnerResponse) => {
        if (!isCurrent()) return;
        if (shipResponse.success) {
          this.deps.updateTargetingCapabilityFromShipList(shipResponse.ships);
        }

        const preferredShip = shipResponse.success ? this.resolvePreferredShip(shipResponse.ships) : undefined;
        const center = preferredShip?.spatial?.positionKm;

        if (!center) {
          this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center: null, detectionRangeKm: 40 });
          appLogger.warn('ColdBootScan cannot load the field without a ship position.');
          return;
        }

        this.unsubscribeCelestialBodyListResponse?.();
        const cbRequest: CelestialBodyListRequest = {
          playerName,
          sessionKey,
          solarSystemId: DEFAULT_SOLAR_SYSTEM_ID,
          positionKm: center,
          distanceKm: DEFAULT_CLUSTER_SPREAD_KM * 2,
          states: ['unscanned', 'active'],
          createdByCharacterId: characterId,
          missionId: this.deps.missionId,
        };
        this.unsubscribeCelestialBodyListResponse = this.fetchAllCelestialBodies(
          cbRequest,
          'ship-exterior.cold-boot-resume',
          (outcome) => {
            if (!isCurrent()) return;
            this.unsubscribeCelestialBodyListResponse = undefined;
            // Seeding against a partial body list would duplicate asteroids that live on unread pages.
            if (outcome.status !== 'complete') {
              appLogger.warn('ColdBootScan field load was incomplete.', {
                status: outcome.status,
                reason: outcome.reason,
                loaded: outcome.items.length,
              });
              this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center, detectionRangeKm: 40 });
              return;
            }
            const detectionRangeKm = this.deps.getDetectionRangeKm();
            this.unsubscribeCelestialBodyListResponse = this.fetchAllCelestialBodies(
              { playerName, sessionKey, solarSystemId: DEFAULT_SOLAR_SYSTEM_ID, positionKm: center,
                distanceKm: detectionRangeKm, states: ['unscanned', 'active'] },
              'ship-exterior.shared-sweep',
              (sharedOutcome) => {
                if (!isCurrent()) return;
                this.unsubscribeCelestialBodyListResponse = undefined;
                if (sharedOutcome.status !== 'complete') {
                  appLogger.warn('ShipExterior shared bodies sweep was incomplete.', sharedOutcome.reason);
                  this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center, detectionRangeKm });
                  return;
                }
                const bodiesById = new Map(
                  [...sharedOutcome.items, ...outcome.items]
                    .filter((body) => body.state !== 'destroyed')
                    .map((body) => [body.id, body]),
                );
                const bodies = [...bodiesById.values()];
                if (bodies.some((body) => {
                  const position = body.spatial?.positionKm;
                  return !position || ![position.x, position.y, position.z].every(Number.isFinite);
                })) {
                  appLogger.warn('ShipExterior body response has invalid spatial position.');
                  this.deps.emitLocalCelestialBodies({ status: 'unavailable', bodies: [], center, detectionRangeKm });
                  return;
                }
                this.deps.emitLocalCelestialBodies({
                  status: bodies.length ? 'loaded' : 'empty',
                  bodies,
                  center,
                  detectionRangeKm,
                });
              },
            );
          },
        );
      },
    );
  }

  seedAsteroidsAroundStarterShip(): void {
    const playerName = this.deps.getPlayerName().trim();
    const characterId = this.deps.getCharacterId()?.trim() ?? '';
    const sessionKey = this.deps.sessionService.getSessionKey()?.trim() ?? '';

    if (!playerName || !characterId || !sessionKey) {
      this.deps.emitColdBootAsteroidSeedIntent({ kind: 'fallback' });
      return;
    }

    this.unsubscribeShipListResponse?.();
    const request: ShipListByOwnerRequest = {
      playerName,
      sessionKey,
      owner: {
        ownerType: 'player-character',
        characterId,
      },
    };
    this.unsubscribeShipListResponse = this.deps.socketService.listShipsByOwner(
      request,
      (response: ShipListByOwnerResponse) => {
        if (!response.success) {
          this.deps.emitColdBootAsteroidSeedIntent({ kind: 'fallback' });
          appLogger.warn(
            'ColdBootScan starter ship lookup failed; requested fallback asteroid seeding.',
            response.message,
          );
          return;
        }

        this.deps.updateTargetingCapabilityFromShipList(response.ships);

        const preferredShip = this.resolvePreferredShip(response.ships);
        const center = preferredShip?.spatial?.positionKm;
        if (!center) {
          this.deps.emitColdBootAsteroidSeedIntent({ kind: 'fallback' });
          appLogger.warn(
            'ColdBootScan ship list missing required spatial.positionKm; requested fallback asteroid seeding.',
          );
          return;
        }

        this.deps.emitColdBootAsteroidSeedIntent({
          kind: 'starter-ship',
          actor: {
            playerName,
            characterId,
            sessionKey,
          },
          context: {
            playerName,
            characterId,
            center,
            launchSeedHint: this.deps.getLaunchSeedHint(),
          },
        });
      },
    );
  }

  dispose(): void {
    this.fieldRequestGeneration += 1;
    this.unsubscribeShipListResponse?.();
    this.unsubscribeCelestialBodyListResponse?.();
    this.unsubscribeLocalCelestialBodyListResponse?.();
    this.unsubscribeShipListResponse = undefined;
    this.unsubscribeCelestialBodyListResponse = undefined;
    this.unsubscribeLocalCelestialBodyListResponse = undefined;
    this.pendingLocalSweepSignature = null;
  }
}
