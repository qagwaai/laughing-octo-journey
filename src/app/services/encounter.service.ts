import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { locale } from '../i18n/locale';
import { encounterShip, type DiscoveryRequest, type ShipEncounter } from '../model/encounter';
import { responseRecord } from './auth-selection-response';
import { FirstCallProgressService } from './first-call-progress.service';
import { appLogger } from './logger';
import { SessionService } from './session.service';
import { createUuidCorrelationId } from './socket-correlation';
import { SocketService } from './socket.service';

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 && !!value.trim();
}

function validDistance(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function validEncounter(value: unknown): value is ShipEncounter {
  if (!responseRecord(value)) return false;
  const { encounterId, shipId, ownerType, label, model, tier, spatial, distanceKm, broadcast, saved } = value;
  if (!responseRecord(spatial) || !responseRecord(spatial['positionKm'])) return false;
  const { x, y, z } = spatial['positionKm'];
  return validId(encounterId) && validId(shipId) && ownerType === 'npc-friendly' &&
    typeof label === 'string' && validId(model) && typeof tier === 'number' && Number.isInteger(tier) && tier >= 1 &&
    spatial['frame'] === 'barycentric' && validId(spatial['solarSystemId']) &&
    [x, y, z, spatial['epochMs']].every(Number.isFinite) && (distanceKm === null || validDistance(distanceKm)) &&
    typeof saved === 'boolean' && (broadcast === null || (responseRecord(broadcast) &&
      ['shipName', 'homePort', 'destination', 'npcId', 'captainName'].every((key) => validId(broadcast[key]))));
}

const text = locale.shipExterior.encounter;

@Injectable({ providedIn: 'root' })
export class EncounterService {
  private readonly session = inject(SessionService);
  private readonly socket = inject(SocketService);
  private readonly progress = inject(FirstCallProgressService);
  private readonly pending = new Map<string, () => void>();
  private readonly records = signal<ShipEncounter[]>([]);
  private readonly actor = computed(() => {
    if (!this.socket.getIsConnected()) return null;
    const characterId = this.session.activeCharacter()?.id;
    const shipId = this.session.activeShip()?.id;
    const sessionKey = this.session.getSessionKey();
    const playerName = this.session.getPlayerName();
    return characterId && shipId && sessionKey && playerName ? { playerName, characterId, shipId, sessionKey } : null;
  }, {
    equal: (a, b) => a?.playerName === b?.playerName && a?.characterId === b?.characterId &&
      a?.shipId === b?.shipId && a?.sessionKey === b?.sessionKey,
  });
  readonly encounters = this.records.asReadonly();
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly listError = signal<string | null>(null);

  constructor() {
    effect((cleanup) => {
      const actor = this.actor();
      this.records.set([]);
      this.error.set(null);
      this.listError.set(null);
      this.saving.set(false);
      if (actor) untracked(() => this.refresh());
      cleanup(() => {
        for (const cancel of this.pending.values()) cancel();
      });
    });
  }

  shipsIn(systemId: string | null) {
    return this.encounters().filter((item) => item.spatial.solarSystemId === systemId).map(encounterShip);
  }

  refresh(): void {
    this.request({ operation: 'encounter-list' }, (response) => {
      const entries = response['encounters'];
      if (!Array.isArray(entries) || !entries.every(validEncounter)) return false;
      this.records.set(entries);
      return true;
    });
  }

  scan(targetType: 'ship' | 'asteroid', targetId: string, onConfirmed: () => void): boolean {
    return this.request({ operation: 'target-scan', targetType, targetId }, (response) => {
      const distance = response['distanceKm'];
      if (response['targetType'] !== targetType || response['targetId'] !== targetId ||
          !validDistance(distance) || distance > 150_000_000) return false;
      const encounter = response['encounter'];
      if (targetType === 'ship') {
        if (!validEncounter(encounter) || encounter.encounterId !== targetId ||
            !this.records().some((item) => item.encounterId === targetId && item.shipId === encounter.shipId)) return false;
        this.records.update((items) => items.map((item) => item.encounterId === targetId ? encounter : item));
        this.progress.notifyChanged();
      } else if (encounter !== undefined) return false;
      onConfirmed();
      return true;
    });
  }

  saveCaptain(encounterId: string): void {
    const item = this.records().find((entry) => entry.encounterId === encounterId);
    if (!item?.broadcast || item.saved || this.saving()) return;
    const npcId = item.broadcast.npcId;
    this.request({ operation: 'contact-add', encounterId, npcId }, (response) => {
      if (response['npcId'] !== npcId || response['saved'] !== true) return false;
      this.records.update((entries) => entries.map((entry) =>
        entry.broadcast?.npcId === npcId ? { ...entry, saved: true } : entry));
      this.progress.notifyContactsChanged();
      return true;
    });
  }

  private request(input: DiscoveryRequest, accept: (response: Record<string, unknown>) => boolean): boolean {
    const actor = this.actor();
    const { operation, ...payload } = input;
    const failure = operation === 'encounter-list' ? this.listError : this.error;
    if (!actor) {
      failure.set(text.unavailable);
      return false;
    }
    const key = input.operation === 'target-scan' ? `${input.targetType}:${input.targetId}` : operation;
    if (this.pending.has(key)) return false;
    failure.set(null);
    if (operation === 'contact-add') this.saving.set(true);
    const correlationId = createUuidCorrelationId();
    const requestIdentity = { operation, entityType: 'contact', containerId: actor.characterId };
    const cancel = () => {
      clearTimeout(timer);
      off();
      this.pending.delete(key);
      if (operation === 'contact-add') this.saving.set(false);
    };
    const timer = setTimeout(() => {
      cancel();
      if (actor === this.actor()) failure.set(text.timeout);
    }, 8000);
    const off = this.socket.on(`${operation}-response`, (response: unknown) => {
      if (!responseRecord(response) || response['correlationId'] !== correlationId || actor !== this.actor()) return;
      const identity = response['requestIdentity'];
      if (!responseRecord(identity) || identity['operation'] !== operation || identity['entityType'] !== 'contact' ||
          identity['containerId'] !== actor.characterId) return;
      if (response['success'] === true &&
          (response['characterId'] !== actor.characterId || response['shipId'] !== actor.shipId)) return;
      cancel();
      if (response['success'] === false) {
        const reason = response['reason'];
        if (reason === 'broadcast-changed' || reason === 'not-identified') {
          failure.set(text.rescan);
          if (input.operation === 'contact-add') {
            this.records.update((items) => items.map((entry) => entry.encounterId === input.encounterId
              ? { ...entry, broadcast: null, saved: false } : entry));
            this.refresh();
          }
        } else if (reason === 'scanner-damaged' || reason === 'scanner-missing') {
          failure.set(locale.shipExterior.emptyState.scannerRequired);
        } else if (reason === 'out-of-range') {
          failure.set(text.outOfRange);
        } else {
          failure.set(text.unavailable);
          appLogger.warn(`[encounter] ${operation} failed: ${String(reason)}`);
        }
      } else if (response['success'] !== true || typeof response['message'] !== 'string' ||
                 'reason' in response || !accept(response)) {
        failure.set(text.unavailable);
        appLogger.error(`[encounter] Invalid ${operation} response.`);
      }
    });
    this.pending.set(key, cancel);
    this.socket.emit(`${operation}-request`, { ...actor, ...payload, correlationId, requestIdentity });
    return true;
  }
}
