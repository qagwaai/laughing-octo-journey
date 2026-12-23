import { expect, type Page } from '@playwright/test';
import type {
  Contact,
  ContactListFailureReason,
  ContactListRequest,
  ContactListResponse,
} from '../../src/app/model/contact-list';
import type { CallLogEntry, CallLogRequest, CallLogResponse } from '../../src/app/model/npc-call';
import { characterBustReadResponse, setupCharacterListTest } from './character-list-scenario';

export const CONTACT_CHARACTER_A = 'contacts-character-a';
export const CONTACT_CHARACTER_B = 'contacts-character-b';

/** A saved contact row with every key Forge sends; not callable unless patched. */
export function savedContact(npcId: string, name: string, patch: Partial<Contact> = {}): Contact {
  return {
    npcId, name, status: 'available', saved: true, callable: false, callReason: 'not-callable',
    distanceKm: null, oneWaySeconds: null, ...patch,
  };
}

export const CONTACT_FIXTURE: Contact[] = [
  savedContact('npc-elias', 'Elias Fujimoto'),
  savedContact('npc-sal', 'Latest Sal Rosenwood', { status: 'unavailable', callReason: 'unavailable' }),
];

export function contactsResponse(request: ContactListRequest, entries: readonly Contact[]): ContactListResponse {
  const normalize = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
  const search = normalize(request.search ?? '');
  const order = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const matches = entries.filter((entry) => normalize(entry.name).includes(search)).sort((left, right) =>
    order.compare(left.name, right.name) || (left.npcId < right.npcId ? -1 : left.npcId > right.npcId ? 1 : 0));
  const offset = request.offset ?? 0;
  const limit = Math.min(request.limit ?? 100, 500);
  return {
    success: true, message: 'ok', playerName: request.playerName, characterId: request.characterId,
    ...(request.shipId ? { shipId: request.shipId } : {}),
    correlationId: request.correlationId, requestIdentity: request.requestIdentity,
    contacts: matches.slice(offset, offset + limit), relationshipCount: entries.length, total: matches.length,
    offset, limit, hasMore: offset + limit < matches.length,
  };
}

/** One page of the fleet-wide call log, newest first as supplied. */
export function callLogResponse(request: CallLogRequest, entries: readonly CallLogEntry[]): CallLogResponse {
  const offset = request.offset ?? 0;
  const limit = request.limit ?? 25;
  return {
    success: true, message: 'ok', characterId: request.characterId, shipId: request.shipId,
    correlationId: request.correlationId, requestIdentity: request.requestIdentity,
    entries: entries.slice(offset, offset + limit), hasMore: offset + limit < entries.length,
  };
}

export function contactsFailure(request: ContactListRequest, reason: ContactListFailureReason): ContactListResponse {
  return {
    success: false, reason, message: 'Contact list is unavailable',
    playerName: request.playerName, characterId: request.characterId,
    correlationId: request.correlationId, requestIdentity: request.requestIdentity,
    contacts: [], relationshipCount: 0, total: 0, offset: request.offset ?? 0, limit: 10, hasMore: false,
  };
}

function isRequest(value: unknown): value is ContactListRequest {
  if (!value || typeof value !== 'object') return false;
  return 'playerName' in value && typeof value.playerName === 'string' &&
    'sessionKey' in value && typeof value.sessionKey === 'string' &&
    'characterId' in value && typeof value.characterId === 'string' &&
    (!('shipId' in value) || typeof value.shipId === 'string') &&
    'correlationId' in value && typeof value.correlationId === 'string' &&
    'requestIdentity' in value && !!value.requestIdentity && typeof value.requestIdentity === 'object' &&
    'containerId' in value.requestIdentity && value.requestIdentity.containerId === value.characterId;
}

export async function setupContactsTest(page: Page, locale: 'en' | 'it' = 'en') {
  await page.addInitScript((code) => {
    localStorage.setItem('stellar.preferredLocale', code);
  }, locale);
  const { mock } = await setupCharacterListTest(page, {
    autoLoadResponse: [
      { id: CONTACT_CHARACTER_A, characterName: 'Pilot A', missions: [{ missionId: 'first-target', status: 'active' }] },
      { id: CONTACT_CHARACTER_B, characterName: 'Pilot B', missions: [{ missionId: 'first-target', status: 'active' }] },
    ],
    onBustReadRequest: (value) => {
      if (!value || typeof value !== 'object' || !('characterId' in value) || typeof value.characterId !== 'string') {
        throw new Error('Expected character bust request identity');
      }
      return { event: 'character-bust-read-response', data: characterBustReadResponse(value.characterId) };
    },
  });
  const requests: ContactListRequest[] = [];
  let responder = (request: ContactListRequest): ContactListResponse | null =>
    contactsResponse(request, request.characterId === CONTACT_CHARACTER_A ? CONTACT_FIXTURE : []);
  mock.on('contact-list-request', (value) => {
    if (!isRequest(value)) throw new Error('Expected scoped and correlated contact-list request');
    requests.push(value);
    const data = responder(value);
    return data ? { event: 'contact-list-response', data } : null;
  });
  // Call recovery and the Calls panel read the fleet log once a ship is active; answer deterministically.
  const callLogRequests: CallLogRequest[] = [];
  let callLog: (request: CallLogRequest) => readonly CallLogEntry[] = () => [];
  mock.on('call-log-request', (value) => {
    const request = value as CallLogRequest;
    callLogRequests.push(request);
    return { event: 'call-log-response', data: callLogResponse(request, callLog(request)) };
  });
  return {
    mock,
    requests,
    callLogRequests,
    respondWith: (next: typeof responder) => { responder = next; },
    respondCallLogWith: (next: typeof callLog) => { callLog = next; },
  };
}

export async function joinContactsCharacter(page: Page, name: 'Pilot A' | 'Pilot B') {
  const character = page.locator('.character-item').filter({ has: page.locator('.character-name', { hasText: name }) });
  await expect(character).toBeVisible();
  await character.locator('.join-link').click();
  await expect(page).toHaveURL(/left:game-main/);
}

export async function openMessageCenterContacts(page: Page, locale: 'en' | 'it' = 'en') {
  await page.getByRole('button', { name: locale === 'it' ? 'Centro messaggi' : 'Message Center', exact: true }).click();
  await page.locator('app-message-center-nav').getByRole('link', { name: locale === 'it' ? 'Contatti' : 'Contacts', exact: true }).click();
}

export async function switchContactsCharacter(page: Page, name: 'Pilot A' | 'Pilot B') {
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await page.locator('.character-list-link').click();
  await expect(page).toHaveURL(/left:character-list/);
  await joinContactsCharacter(page, name);
}
