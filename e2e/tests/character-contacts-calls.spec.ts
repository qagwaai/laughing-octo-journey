import { expect, test, type Page } from '@playwright/test';
import type { Contact } from '../../src/app/model/contact-list';
import type { NpcCall, NpcCallChoice, NpcCallRequest } from '../../src/app/model/npc-call';
import { CHARACTER_LIST_DEFAULT_SHIP } from '../fixtures/character-list-scenario';
import {
  CONTACT_CHARACTER_A,
  CONTACT_FIXTURE,
  contactsResponse,
  joinContactsCharacter,
  openMessageCenterContacts,
  savedContact,
  setupContactsTest,
} from '../fixtures/contacts-scenario';

test.use({ storageState: { cookies: [], origins: [] } });

const JAX = 'npc-jax';
const LIGHT_SPEED_KM_S = 299792.458;
const PORTRAIT = '/images/portraits/angular__medium__short-crop__silver__almond__amber__warm__none__full-beard__brow-left__none.jpeg';
const CHOICES: NpcCallChoice[] = [
  { choiceId: 'repairs', text: 'Where can I get repairs?' },
  { choiceId: 'tow', text: 'Can you tow me?' },
  { choiceId: 'goodbye', text: 'Goodbye' },
];
type ForgeCall = Pick<NpcCall, 'state' | 'revision' | 'line' | 'choices' | 'notice'> &
  Partial<Pick<NpcCall, 'distanceKm' | 'oneWaySeconds'>>;

const jaxContact = () => savedContact(JAX, 'Jax', {
  callable: true, callReason: null, distanceKm: 100, oneWaySeconds: 100 / LIGHT_SPEED_KM_S,
});
const answered = (revision: number, line: string): ForgeCall => ({ state: 'answered', revision, line, choices: CHOICES, notice: null });

/** Scripted Forge: dial and poll report the current snapshot; a reply goes pending and hang-up ends the call. */
async function setupCallTest(page: Page, contacts: Contact[]) {
  const controls = await setupContactsTest(page);
  controls.respondWith((request) => contactsResponse(request, contacts));
  const calls: NpcCallRequest[] = [];
  let forge: ForgeCall = { state: 'connecting', revision: 0, line: null, choices: [], notice: null };
  controls.mock.on('npc-call-request', (value) => {
    const request = value as NpcCallRequest;
    calls.push(request);
    if (request.action === 'reply') forge = { state: 'pending', revision: forge.revision + 1, line: null, choices: [], notice: null };
    if (request.action === 'hang-up') forge = { state: 'hung-up', revision: forge.revision + 1, line: null, choices: [], notice: null };
    return {
      event: 'npc-call-response',
      data: {
        success: true, message: 'ok', characterId: request.characterId, shipId: request.shipId,
        call: { callId: request.callId, npcId: request.npcId, distanceKm: 100, oneWaySeconds: 100 / LIGHT_SPEED_KM_S, ...forge },
      },
    };
  });
  controls.mock.on('npc-bust-read-request', (value) => ({
    event: 'npc-bust-read-response',
    data: {
      success: true, message: '', npcId: (value as { npcId: string }).npcId, deterministicSeed: 'npc-jax-v1',
      descriptor: {
        schemaVersion: 'sw-15-m1-v1', presetVersion: 'v1', faceShape: 'angular', skinTone: 'medium',
        hairStyle: 'short-crop', hairColor: 'silver', eyeStyle: 'almond', eyeColor: 'amber',
        expressionPreset: 'warm', apparelAccent: 'none', facialHair: 'full-beard', scar: 'brow-left', tattoo: 'none',
      },
    },
  }));
  controls.respondCallLogWith(() => calls.length ? [{
    callId: calls[0].callId, characterId: CONTACT_CHARACTER_A, shipId: CHARACTER_LIST_DEFAULT_SHIP.id,
    speakerName: 'Pilot A', npcId: JAX, captainName: 'Jax', startedAt: '2026-12-22T10:00:00Z',
    answeredAt: forge.state === 'connecting' ? null : '2026-12-22T10:00:01Z', outcome: forge.state,
  }] : []);
  return { ...controls, calls, setForge: (next: ForgeCall) => { forge = next; } };
}

const contactRow = (page: Page, npcId: string) => page.getByTestId('contacts-list').locator(`li[data-npc-id="${npcId}"]`);
const messageCenterSection = (page: Page, name: 'Contacts' | 'Calls') =>
  page.locator('app-message-center-nav').getByRole('link', { name, exact: true }).click();

test('gates Video Call on Forge eligibility, replies by choice and keeps the live call reachable from the dock', async ({ page }) => {
  const farKm = 700_000;
  const controls = await setupCallTest(page, [
    jaxContact(),
    savedContact('npc-vega', 'Vega Traffic', { callReason: 'out-of-range', distanceKm: farKm, oneWaySeconds: farKm / LIGHT_SPEED_KM_S }),
    CONTACT_FIXTURE[0],
  ]);
  await joinContactsCharacter(page, 'Pilot A');
  await openMessageCenterContacts(page);
  const jax = contactRow(page, JAX);
  await expect(jax.getByTestId('contact-range')).toHaveText('100 km away, 0.334 ms one-way signal delay');
  await expect(jax.getByTestId('contact-video-call')).toBeEnabled();
  const vega = contactRow(page, 'npc-vega');
  await expect(vega.getByTestId('contact-video-call')).toBeDisabled();
  await expect(vega.getByTestId('contact-range')).toHaveText('700,000 km away, 2.33 s one-way signal delay');
  await expect(vega.getByTestId('contact-call-hint')).toHaveText(
    'Out of range: live video calls reach two light-seconds (599,584.916 km). Asynchronous messaging is forthcoming; nothing is sent or queued.');
  await expect(contactRow(page, 'npc-elias').getByTestId('contact-video-call')).toBeDisabled();
  await expect(contactRow(page, 'npc-elias').getByTestId('contact-call-hint')).toHaveText('This contact does not take video calls.');
  expect(controls.requests.at(-1)?.shipId).toBe(CHARACTER_LIST_DEFAULT_SHIP.id);
  expect(controls.calls).toHaveLength(0);

  await jax.getByTestId('contact-video-call').click();
  await expect(page).toHaveURL(/left:message-center\/calls/);
  const call = page.getByTestId('active-call');
  await expect(call).toHaveAttribute('data-npc-id', JAX);
  await expect(call).toHaveAttribute('data-call-phase', 'connecting');
  await expect(page.getByTestId('call-portrait-placeholder')).toHaveText('Connecting...');
  await expect(page.getByTestId('call-delay')).toHaveText('Signal delay: 0.334 ms one way, 0.667 ms reply round trip (100 km apart)');
  expect(controls.calls[0]).toMatchObject({ action: 'dial', npcId: JAX, characterId: CONTACT_CHARACTER_A, shipId: CHARACTER_LIST_DEFAULT_SHIP.id });
  controls.setForge(answered(1, 'Jax here. You look like you need a hand.'));
  await expect(call).toHaveAttribute('data-call-phase', 'answered');
  await expect(page.getByTestId('call-portrait')).toHaveAttribute('src', PORTRAIT);
  await expect(page.getByTestId('call-line')).toHaveText('Jax: Jax here. You look like you need a hand.');
  await expect(page.getByTestId('call-question-form')).toHaveCount(0);
  await page.getByTestId('call-choices').getByRole('button', { name: 'Where can I get repairs?', exact: true }).click();
  await expect(call).toHaveAttribute('data-call-phase', 'pending');
  await expect(page.getByTestId('call-last-reply')).toContainText('Where can I get repairs?');
  expect(controls.calls.find((request) => request.action === 'reply')).toMatchObject({ choiceId: 'repairs', revision: 1 });
  controls.setForge(answered(3, 'Vesta Yard can patch your hull.'));
  await expect(page.getByTestId('call-line')).toHaveText('Jax: Vesta Yard can patch your hull.');
  await expect(page.getByTestId('active-call-dock')).toHaveCount(0);

  await messageCenterSection(page, 'Contacts');
  const dock = page.getByTestId('active-call-dock');
  await expect(dock).toHaveAttribute('data-npc-id', JAX);
  await expect(page.getByTestId('active-call-dock-phase')).toHaveText('Connected');
  await expect(jax.getByTestId('contact-in-call')).toHaveText('In call');
  await page.getByTestId('active-call-dock-return').click();
  await expect(page).toHaveURL(/left:message-center\/calls/);
  await expect(dock).toHaveCount(0);
  await expect(page.getByTestId('call-line')).toHaveText('Jax: Vesta Yard can patch your hull.');

  await messageCenterSection(page, 'Contacts');
  await page.getByTestId('active-call-dock-hang-up').click();
  await expect(page.getByTestId('active-call-dock-phase')).toHaveText('Hung up');
  expect(controls.calls.filter((request) => request.action === 'hang-up')).toHaveLength(1);
  await page.getByTestId('active-call-dock-dismiss').click();
  await expect(dock).toHaveCount(0);
  await expect(jax.getByTestId('contact-video-call')).toBeEnabled();
  await messageCenterSection(page, 'Calls');
  await expect(page.getByTestId('call-idle')).toBeVisible();
  const entry = page.getByTestId('call-log-table').locator(`tr[data-npc-id="${JAX}"]`);
  await expect(entry).toHaveAttribute('data-outcome', 'hung-up');
  await expect(entry).toHaveAttribute('data-call-id', controls.calls[0].callId);
  await expect(entry).toContainText('Pilot A');
  expect(new Set(controls.calls.map((request) => request.callId)).size).toBe(1);
});

test('offers a typed question only in ai-assisted mode and grays out the portrait when the signal is lost', async ({ page }) => {
  const controls = await setupCallTest(page, [jaxContact()]);
  await joinContactsCharacter(page, 'Pilot A');
  controls.mock.push('welcome', { id: 'pw-mock', message: 'Welcome', dialogueMode: 'ai-assisted' });
  await openMessageCenterContacts(page);
  await contactRow(page, JAX).getByTestId('contact-video-call').click();
  controls.setForge(answered(1, 'Jax here.'));
  const question = page.getByTestId('call-question');
  await expect(question).toHaveAttribute('maxlength', '240');
  await question.fill('Which station is close enough for repairs?');
  await expect(page.getByTestId('call-question-form')).toContainText('198 characters left');
  await page.getByTestId('call-ask').click();
  await expect(page.getByTestId('active-call')).toHaveAttribute('data-call-phase', 'pending');
  const reply = controls.calls.find((request) => request.action === 'reply');
  expect(reply).toMatchObject({ revision: 1, question: 'Which station is close enough for repairs?' });
  expect(reply).not.toHaveProperty('choiceId');
  controls.setForge(answered(3, 'Vesta Yard is close enough for repairs.'));
  await expect(page.getByTestId('call-line')).toHaveText('Jax: Vesta Yard is close enough for repairs.');
  await expect(question).toHaveValue('');

  controls.setForge({
    state: 'disconnected', revision: 4, line: null, choices: [], notice: 'out-of-range',
    distanceKm: 600_000, oneWaySeconds: 600_000 / LIGHT_SPEED_KM_S,
  });
  await expect(page.getByTestId('call-disconnected-overlay')).toHaveText('Disconnected');
  await expect(page.locator('.portrait-frame')).toHaveClass(/disconnected/);
  await expect(page.getByTestId('call-portrait')).toHaveAttribute('src', PORTRAIT);
  await expect(page.getByTestId('call-portrait')).toHaveCSS('filter', 'grayscale(1) brightness(0.7)');
  await expect(page.getByTestId('call-hang-up')).toHaveCount(0);
  await expect(page.getByTestId('call-notice')).toContainText('Out of range: live video calls reach two light-seconds.');
  await expect(page.getByTestId('call-again')).toBeEnabled();
  await page.getByTestId('call-dismiss').click();
  await expect(page.getByTestId('call-idle')).toBeVisible();
  await expect(page.getByTestId('call-log-table').locator(`tr[data-npc-id="${JAX}"]`)).toHaveAttribute('data-outcome', 'disconnected');
});
