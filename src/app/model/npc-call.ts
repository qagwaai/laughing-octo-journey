export const NPC_CALL_REQUEST_EVENT = 'npc-call-request';
export const NPC_CALL_RESPONSE_EVENT = 'npc-call-response';
export const CALL_LOG_REQUEST_EVENT = 'call-log-request';
export const CALL_LOG_RESPONSE_EVENT = 'call-log-response';

/** Inclusive live-call limit: two light-seconds, compared before rounding. */
export const CALL_RANGE_KM = 599584.916;
export const LIGHT_SPEED_KM_S = 299792.458;
export const CALL_QUESTION_MAX_LENGTH = 240;
export const CALL_LOG_MAX_LIMIT = 100;

export type NpcCallAction = 'dial' | 'poll' | 'reply' | 'hang-up';
export type NpcCallLocale = 'en' | 'it';

export const NPC_CALL_STATES = [
  'connecting',
  'answered',
  'pending',
  'cancelled',
  'hung-up',
  'disconnected',
  'refused',
] as const;
export type NpcCallState = (typeof NPC_CALL_STATES)[number];

/** Terminal states accept no replies; late responses after them are discarded. */
export const NPC_CALL_TERMINAL_STATES: readonly NpcCallState[] = ['cancelled', 'hung-up', 'disconnected', 'refused'];
/** Call-log outcomes that may be recovered and polled again. */
export const NPC_CALL_RECOVERABLE_STATES: readonly NpcCallState[] = ['connecting', 'answered', 'pending'];

export const NPC_CALL_NOTICES = ['ai-unavailable', 'out-of-range', 'position-unavailable', 'unavailable', 'expired'] as const;
export type NpcCallNotice = (typeof NPC_CALL_NOTICES)[number];

export const NPC_CALL_CHOICE_IDS = ['repairs', 'tow', 'goodbye'] as const;
export type NpcCallChoiceId = (typeof NPC_CALL_CHOICE_IDS)[number];

export const COMMUNICATIONS_FAILURE_REASONS = [
  'invalid-session',
  'invalid-request',
  'character-not-found',
  'ship-not-found',
  'target-not-found',
  'position-unavailable',
  'out-of-range',
  'scanner-missing',
  'scanner-damaged',
  'not-identified',
  'broadcast-changed',
  'not-saved',
  'unavailable',
  'not-callable',
  'first-target-required',
  'wrong-speaker',
  'call-not-found',
  'call-ended',
  'turn-conflict',
  'off-topic',
  'ai-unavailable',
  'internal-error',
] as const;
export type CommunicationsFailureReason = (typeof COMMUNICATIONS_FAILURE_REASONS)[number];

export interface CommunicationsIdentity<TOperation extends 'npc-call' | 'call-log'> {
  operation: TOperation;
  entityType: 'contact';
  containerId: string;
}

/** Speaker scope shared by every communications request. */
export interface CommunicationsScope {
  playerName: string;
  sessionKey: string;
  characterId: string;
  shipId: string;
}

export interface CommunicationsFailure {
  success: false;
  message: string;
  reason: CommunicationsFailureReason;
  correlationId: unknown;
  requestIdentity: unknown;
}

export interface CommunicationsClientFailure {
  success: false;
  clientError: 'timeout' | 'invalid-response';
}

export interface NpcCallChoice {
  choiceId: NpcCallChoiceId;
  text: string;
}

export interface NpcCall {
  callId: string;
  npcId: string;
  state: NpcCallState;
  revision: number;
  distanceKm: number | null;
  oneWaySeconds: number | null;
  line: string | null;
  choices: NpcCallChoice[];
  notice: NpcCallNotice | null;
}

export interface NpcCallRequest extends CommunicationsScope {
  correlationId: string;
  requestIdentity: CommunicationsIdentity<'npc-call'>;
  action: NpcCallAction;
  callId: string;
  npcId: string;
  locale?: NpcCallLocale;
  revision?: number;
  choiceId?: NpcCallChoiceId;
  question?: string;
}

export interface NpcCallSuccess {
  success: true;
  message: string;
  characterId: string;
  shipId: string;
  correlationId: string;
  requestIdentity: CommunicationsIdentity<'npc-call'>;
  call: NpcCall;
}

export type NpcCallResponse = NpcCallSuccess | CommunicationsFailure;

export interface CallLogQuery extends CommunicationsScope {
  offset?: number;
  limit?: number;
}

export interface CallLogRequest extends CallLogQuery {
  correlationId: string;
  requestIdentity: CommunicationsIdentity<'call-log'>;
}

export interface CallLogEntry {
  callId: string;
  characterId: string;
  shipId: string;
  speakerName: string;
  npcId: string;
  captainName: string;
  /** UTC date-time. */
  startedAt: string;
  /** UTC date-time, or null when the call never connected. */
  answeredAt: string | null;
  outcome: NpcCallState;
}

export interface CallLogSuccess {
  success: true;
  message: string;
  characterId: string;
  shipId: string;
  correlationId: string;
  requestIdentity: CommunicationsIdentity<'call-log'>;
  entries: CallLogEntry[];
  hasMore: boolean;
}

export type CallLogResponse = CallLogSuccess | CommunicationsFailure;
export type CallLogResult = CallLogResponse | CommunicationsClientFailure;

export function isTerminalCallState(state: NpcCallState): boolean {
  return NPC_CALL_TERMINAL_STATES.includes(state);
}
