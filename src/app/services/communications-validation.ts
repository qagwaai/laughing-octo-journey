import {
  COMMUNICATIONS_FAILURE_REASONS,
  NPC_CALL_CHOICE_IDS,
  NPC_CALL_NOTICES,
  NPC_CALL_STATES,
  type CommunicationsFailure,
  type CommunicationsIdentity,
  type CommunicationsScope,
  type NpcCall,
  type NpcCallChoice,
} from '../model/npc-call';
import { responseRecord } from './auth-selection-response';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
const CALL_KEYS = ['callId', 'npcId', 'state', 'revision', 'distanceKm', 'oneWaySeconds', 'line', 'choices', 'notice'];

export function nonblankText(value: unknown): value is string {
  return typeof value === 'string' && /\S/.test(value);
}

export function validUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function validDateTime(value: unknown): value is string {
  return typeof value === 'string' && DATE_TIME_PATTERN.test(value) && Number.isFinite(Date.parse(value));
}

export function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => key in value);
}

function nullableMeasure(value: unknown): boolean {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function includes(values: readonly string[], value: unknown): boolean {
  return typeof value === 'string' && values.includes(value);
}

/** True when the response belongs to this request: same correlation and request identity. */
export function matchesCommunicationsRequest(
  value: unknown,
  request: { correlationId: string; requestIdentity: CommunicationsIdentity<'npc-call' | 'call-log'> },
): value is Record<string, unknown> {
  if (!responseRecord(value) || value['correlationId'] !== request.correlationId) return false;
  const identity = value['requestIdentity'];
  return responseRecord(identity) && identity['operation'] === request.requestIdentity.operation &&
    identity['entityType'] === 'contact' && identity['containerId'] === request.requestIdentity.containerId;
}

export function validCommunicationsFailure(value: Record<string, unknown>): value is Record<string, unknown> & CommunicationsFailure {
  return value['success'] === false && typeof value['message'] === 'string' &&
    includes(COMMUNICATIONS_FAILURE_REASONS, value['reason']);
}

/** Success envelope: echoes the speaker and ship and carries no failure reason. */
export function validCommunicationsSuccess(value: Record<string, unknown>, scope: CommunicationsScope): boolean {
  return value['success'] === true && typeof value['message'] === 'string' && !('reason' in value) &&
    value['characterId'] === scope.characterId && value['shipId'] === scope.shipId;
}

function validChoice(value: unknown): value is NpcCallChoice {
  return responseRecord(value) && includes(NPC_CALL_CHOICE_IDS, value['choiceId']) && typeof value['text'] === 'string';
}

export function validNpcCall(value: unknown): value is NpcCall {
  return responseRecord(value) && exactKeys(value, CALL_KEYS) && validUuid(value['callId']) &&
    nonblankText(value['npcId']) && includes(NPC_CALL_STATES, value['state']) &&
    typeof value['revision'] === 'number' && Number.isSafeInteger(value['revision']) && value['revision'] >= 0 &&
    nullableMeasure(value['distanceKm']) && nullableMeasure(value['oneWaySeconds']) &&
    (value['line'] === null || typeof value['line'] === 'string') &&
    Array.isArray(value['choices']) && value['choices'].every(validChoice) &&
    (value['notice'] === null || includes(NPC_CALL_NOTICES, value['notice']));
}
