export const CONTACT_LIST_REQUEST_EVENT = 'contact-list-request';
export const CONTACT_LIST_RESPONSE_EVENT = 'contact-list-response';

export const CONTACT_CALL_REASONS = [
  'ship-required',
  'not-callable',
  'unavailable',
  'first-target-required',
  'wrong-speaker',
  'out-of-range',
  'position-unavailable',
] as const;
export type ContactCallReason = (typeof CONTACT_CALL_REASONS)[number];

export interface Contact {
  npcId: string;
  /** Current authoritative name, or durable latest name when the NPC record is missing. */
  name: string;
  /** Record presence only, not call reachability or gameplay status. */
  status: 'available' | 'unavailable';
  saved: true;
  /** Only Forge marks a contact callable; dial rechecks eligibility. */
  callable: boolean;
  /** Null exactly when callable. */
  callReason: ContactCallReason | null;
  distanceKm: number | null;
  oneWaySeconds: number | null;
}

export interface ContactListIdentity {
  operation: 'contact-list';
  entityType: 'contact';
  containerId: string;
  [key: string]: unknown;
}

export interface ContactListQuery {
  playerName: string;
  sessionKey: string;
  characterId: string;
  /** Active owned ship; required for callable:true. */
  shipId?: string;
  search?: string;
  offset?: number;
  limit?: number;
}

export interface ContactListRequest extends ContactListQuery {
  correlationId: string;
  requestIdentity: ContactListIdentity;
}

interface ContactListEnvelope {
  message: string;
  playerName: string;
  shipId?: string;
  contacts: Contact[];
  relationshipCount: number;
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export interface ContactListSuccess extends ContactListEnvelope {
  success: true;
  characterId: string;
  correlationId: string;
  requestIdentity: ContactListIdentity;
}

export type ContactListFailureReason = 'invalid-session' | 'character-not-found' | 'invalid-request' | 'internal-error';

export interface ContactListFailure extends ContactListEnvelope {
  success: false;
  reason: ContactListFailureReason;
  characterId?: string;
  correlationId: unknown;
  requestIdentity: unknown;
}

export type ContactListResponse = ContactListSuccess | ContactListFailure;

export interface ContactListClientFailure {
  success: false;
  clientError: 'timeout' | 'invalid-response';
}

export type ContactListResult = ContactListResponse | ContactListClientFailure;
