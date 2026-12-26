import { Injectable, inject } from '@angular/core';
import {
  CALL_LOG_MAX_LIMIT,
  CALL_LOG_REQUEST_EVENT,
  CALL_LOG_RESPONSE_EVENT,
  NPC_CALL_STATES,
  type CallLogEntry,
  type CallLogQuery,
  type CallLogRequest,
  type CallLogResponse,
  type CallLogResult,
} from '../model/npc-call';
import { responseRecord } from './auth-selection-response';
import {
  exactKeys,
  matchesCommunicationsRequest,
  nonblankText,
  validCommunicationsFailure,
  validCommunicationsSuccess,
  validDateTime,
  validUuid,
} from './communications-validation';
import { appLogger } from './logger';
import { createUuidCorrelationId } from './socket-correlation';
import { SocketService } from './socket.service';

export const CALL_LOG_TIMEOUT_MS = 15_000;
export const CALL_LOG_DEFAULT_LIMIT = 25;

const ENTRY_KEYS = ['callId', 'characterId', 'shipId', 'speakerName', 'npcId', 'captainName', 'startedAt', 'answeredAt', 'outcome'];

function validEntry(value: unknown): value is CallLogEntry {
  return responseRecord(value) && exactKeys(value, ENTRY_KEYS) && validUuid(value['callId']) &&
    nonblankText(value['characterId']) && nonblankText(value['shipId']) && typeof value['speakerName'] === 'string' &&
    nonblankText(value['npcId']) && typeof value['captainName'] === 'string' && validDateTime(value['startedAt']) &&
    (value['answeredAt'] === null || validDateTime(value['answeredAt'])) &&
    typeof value['outcome'] === 'string' && (NPC_CALL_STATES as readonly string[]).includes(value['outcome']);
}

function validResponse(value: Record<string, unknown>, request: CallLogRequest): value is Record<string, unknown> & CallLogResponse {
  if (value['success'] === false) return validCommunicationsFailure(value);
  const entries = value['entries'];
  return validCommunicationsSuccess(value, request) && typeof value['hasMore'] === 'boolean' &&
    Array.isArray(entries) && entries.length <= (request.limit ?? CALL_LOG_DEFAULT_LIMIT) && entries.every(validEntry) &&
    new Set(entries.map((entry: CallLogEntry) => entry.callId)).size === entries.length;
}

@Injectable({ providedIn: 'root' })
export class CallLogService {
  private readonly socket = inject(SocketService);

  /** Reads one page of the fleet call log, newest first. Returns a cancel function. */
  listCalls(query: CallLogQuery, onResponse: (result: CallLogResult) => void): () => void {
    const request: CallLogRequest = {
      ...query,
      offset: query.offset ?? 0,
      limit: Math.min(Math.max(query.limit ?? CALL_LOG_DEFAULT_LIMIT, 1), CALL_LOG_MAX_LIMIT),
      correlationId: createUuidCorrelationId(),
      requestIdentity: { operation: 'call-log', entityType: 'contact', containerId: query.characterId },
    };
    let finished = false;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout>;
    const cancel = () => {
      finished = true;
      clearTimeout(timer);
      unsubscribe();
    };
    const finish = (result: CallLogResult) => {
      if (finished) return;
      cancel();
      onResponse(result);
    };
    unsubscribe = this.socket.on(CALL_LOG_RESPONSE_EVENT, (value: unknown) => {
      if (finished || !matchesCommunicationsRequest(value, request)) return;
      if (!validResponse(value, request)) {
        appLogger.warn('[call-log] Invalid matched response');
        finish({ success: false, clientError: 'invalid-response' });
        return;
      }
      finish(value);
    });
    timer = setTimeout(() => {
      appLogger.warn('[call-log] Request timed out');
      finish({ success: false, clientError: 'timeout' });
    }, CALL_LOG_TIMEOUT_MS);
    this.socket.emit(CALL_LOG_REQUEST_EVENT, request);
    return cancel;
  }
}
