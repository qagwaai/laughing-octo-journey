import { Injectable, inject } from '@angular/core';
import {
  NPC_BUST_READ_REQUEST_EVENT,
  NPC_BUST_READ_RESPONSE_EVENT,
  type BustDescriptorInput,
} from '../model/bust-descriptor';
import { buildPortraitFilename } from '../page/character/components/character-preview-image/character-preview-image';
import { responseRecord } from './auth-selection-response';
import { appLogger } from './logger';
import { SessionService } from './session.service';
import { createUuidCorrelationId } from './socket-correlation';
import { SocketService } from './socket.service';

export const NPC_PORTRAIT_TIMEOUT_MS = 10_000;
const PORTRAIT_BASE_PATH = '/images/portraits';
const DESCRIPTOR_FIELDS: readonly (keyof BustDescriptorInput)[] = [
  'faceShape',
  'skinTone',
  'hairStyle',
  'hairColor',
  'eyeStyle',
  'eyeColor',
  'expressionPreset',
  'apparelAccent',
  'facialHair',
  'scar',
  'tattoo',
];

function validDescriptor(value: unknown): value is BustDescriptorInput {
  if (!responseRecord(value)) return false;
  return DESCRIPTOR_FIELDS.every((field) => {
    const fieldValue = value[field];
    return typeof fieldValue === 'string' && /^[a-z0-9-]+$/.test(fieldValue);
  });
}

/** Resolves NPC call portraits from Forge's stored bust descriptor. */
@Injectable({ providedIn: 'root' })
export class NpcPortraitService {
  private readonly socket = inject(SocketService);
  private readonly session = inject(SessionService);
  private readonly cache = new Map<string, string>();

  /** Calls back with the portrait path, or null when it cannot be resolved. Returns a cancel function. */
  loadPortrait(npcId: string, onResult: (src: string | null) => void): () => void {
    const cached = this.cache.get(npcId);
    if (cached) {
      onResult(cached);
      return () => {};
    }
    const playerName = this.session.getPlayerName();
    const sessionKey = this.session.getSessionKey();
    if (!playerName || !sessionKey || !this.socket.getIsConnected()) {
      onResult(null);
      return () => {};
    }

    const correlationId = createUuidCorrelationId();
    const requestIdentity = { operation: 'npc-bust-read', entityType: 'npc-bust', containerId: npcId };
    let finished = false;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      finished = true;
      clearTimeout(timer);
      unsubscribe();
    };
    const finish = (src: string | null) => {
      if (finished) return;
      cancel();
      if (src) this.cache.set(npcId, src);
      onResult(src);
    };
    unsubscribe = this.socket.on(NPC_BUST_READ_RESPONSE_EVENT, (value: unknown) => {
      if (finished || !responseRecord(value) || value['correlationId'] !== correlationId) return;
      if (value['success'] !== true || value['npcId'] !== npcId || !validDescriptor(value['descriptor'])) {
        appLogger.warn('[npc-portrait] Portrait descriptor unavailable');
        finish(null);
        return;
      }
      finish(`${PORTRAIT_BASE_PATH}/${buildPortraitFilename(value['descriptor'])}`);
    });
    timer = setTimeout(() => {
      appLogger.warn('[npc-portrait] Portrait request timed out');
      finish(null);
    }, NPC_PORTRAIT_TIMEOUT_MS);
    this.socket.emit(NPC_BUST_READ_REQUEST_EVENT, { playerName, sessionKey, correlationId, requestIdentity, npcId });
    return cancel;
  }
}
