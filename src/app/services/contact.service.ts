import { Injectable, inject } from '@angular/core';
import {
  CONTACT_CALL_REASONS,
  CONTACT_LIST_REQUEST_EVENT,
  CONTACT_LIST_RESPONSE_EVENT,
  type Contact,
  type ContactListQuery,
  type ContactListRequest,
  type ContactListResponse,
  type ContactListResult,
} from '../model/contact-list';
import { CALL_RANGE_KM } from '../model/npc-call';
import { responseRecord } from './auth-selection-response';
import { appLogger } from './logger';
import { createUuidCorrelationId } from './socket-correlation';
import { SocketService } from './socket.service';

export const CONTACT_LIST_TIMEOUT_MS = 15_000;

const CONTACT_KEYS = ['npcId', 'name', 'status', 'saved', 'callable', 'callReason', 'distanceKm', 'oneWaySeconds'];

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && /\S/.test(value);
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function nullableMeasure(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function validContact(value: unknown): value is Contact {
  if (!responseRecord(value) || !nonblank(value['npcId']) || !nonblank(value['name']) ||
      (value['status'] !== 'available' && value['status'] !== 'unavailable') || value['saved'] !== true ||
      typeof value['callable'] !== 'boolean' || !nullableMeasure(value['distanceKm']) ||
      !nullableMeasure(value['oneWaySeconds']) || !Object.keys(value).every((key) => CONTACT_KEYS.includes(key)) ||
      !CONTACT_KEYS.every((key) => key in value)) return false;
  if (value['callable']) {
    return value['status'] === 'available' && value['callReason'] === null &&
      value['distanceKm'] !== null && value['distanceKm'] <= CALL_RANGE_KM &&
      value['oneWaySeconds'] !== null && value['oneWaySeconds'] <= 2;
  }
  return typeof value['callReason'] === 'string' &&
    (CONTACT_CALL_REASONS as readonly string[]).includes(value['callReason']);
}

function validResponse(value: Record<string, unknown>, request: ContactListRequest): value is Record<string, unknown> & ContactListResponse {
  if (typeof value['message'] !== 'string' || value['playerName'] !== request.playerName ||
      (value['shipId'] !== undefined && typeof value['shipId'] !== 'string') ||
      !Array.isArray(value['contacts']) || !value['contacts'].every(validContact) ||
      !count(value['relationshipCount']) || !count(value['total']) ||
      !count(value['offset']) || !count(value['limit']) || value['limit'] < 1 || value['limit'] > 500 ||
      typeof value['hasMore'] !== 'boolean') return false;

  if (value['success'] === false) {
    return typeof value['reason'] === 'string' &&
      ['invalid-session', 'character-not-found', 'invalid-request', 'internal-error'].includes(value['reason']) &&
      (value['characterId'] === undefined || value['characterId'] === '' || value['characterId'] === request.characterId) &&
      value['contacts'].length === 0 && value['relationshipCount'] === 0 && value['total'] === 0 &&
      value['hasMore'] === false;
  }

  if (value['success'] !== true || 'reason' in value || value['characterId'] !== request.characterId ||
      value['offset'] !== (request.offset ?? 0) || value['relationshipCount'] < value['total'] ||
      value['hasMore'] !== (value['offset'] + value['limit'] < value['total'])) return false;

  const contacts = value['contacts'];
  return contacts.length <= value['limit'] && contacts.length <= Math.max(0, value['total'] - value['offset']) &&
    !(contacts.length === 0 && value['offset'] < value['total']) &&
    new Set(contacts.map((contact) => contact.npcId)).size === contacts.length;
}

@Injectable({ providedIn: 'root' })
export class ContactService {
  private readonly socket = inject(SocketService);

  listContacts(query: ContactListQuery, onResponse: (response: ContactListResult) => void): () => void {
    const request: ContactListRequest = {
      ...query,
      correlationId: createUuidCorrelationId(),
      requestIdentity: { operation: 'contact-list', entityType: 'contact', containerId: query.characterId },
    };
    let finished = false;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      finished = true;
      clearTimeout(timer);
      unsubscribe();
    };
    const finish = (result: ContactListResult) => {
      if (finished) return;
      cancel();
      onResponse(result);
    };
    unsubscribe = this.socket.on(CONTACT_LIST_RESPONSE_EVENT, (value: unknown) => {
      if (finished || !responseRecord(value) || value['correlationId'] !== request.correlationId) return;
      const identity = value['requestIdentity'];
      if (!responseRecord(identity) || identity['operation'] !== request.requestIdentity.operation ||
          identity['entityType'] !== request.requestIdentity.entityType ||
          identity['containerId'] !== request.characterId) {
        appLogger.warn('[contact-list] Dropping response with mismatched request identity');
        return;
      }
      if (!validResponse(value, request)) {
        appLogger.warn('[contact-list] Invalid matched response');
        finish({ success: false, clientError: 'invalid-response' });
        return;
      }
      finish(value);
    });
    timer = setTimeout(() => {
      appLogger.warn('[contact-list] Request timed out');
      finish({ success: false, clientError: 'timeout' });
    }, CONTACT_LIST_TIMEOUT_MS);
    this.socket.emit(CONTACT_LIST_REQUEST_EVENT, request);
    return cancel;
  }
}
