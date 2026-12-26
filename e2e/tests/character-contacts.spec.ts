import { expect, test } from '@playwright/test';
import type { Contact } from '../../src/app/model/contact-list';
import { CHARACTER_LIST_DEFAULT_SHIP } from '../fixtures/character-list-scenario';
import {
  CONTACT_CHARACTER_A,
  CONTACT_CHARACTER_B,
  CONTACT_FIXTURE,
  contactsFailure,
  contactsResponse,
  joinContactsCharacter,
  openMessageCenterContacts,
  savedContact,
  setupContactsTest,
  switchContactsCharacter,
} from '../fixtures/contacts-scenario';
import { navigateWithinSession } from '../fixtures/shared-session-bootstrap';

test.use({ storageState: { cookies: [], origins: [] } });

test('opens Message Center then Contacts by keyboard in pinned/mini rails while preserving the game, scanning panel and fragment', async ({ page }) => {
  const { requests } = await setupContactsTest(page);
  await expect(page.getByRole('button', { name: 'Message Center', exact: true })).toBeDisabled();
  await joinContactsCharacter(page, 'Pilot A');
  await navigateWithinSession(page, new URL(page.url()).pathname + '#contacts-check');
  const before = new URL(page.url());
  const menu = page.locator('app-guarded-left-menu nav');
  await menu.locator('.pin-toggle').click();
  await expect(menu).toHaveClass(/is-pinned/);
  const open = page.getByRole('button', { name: 'Message Center', exact: true });
  await open.focus();
  await open.press('Enter');
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await expect(page.getByText('Back to game', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Message Center', exact: true })).toHaveAttribute('aria-current', 'page');
  expect(requests).toHaveLength(0);
  const contacts = page.locator('app-message-center-nav').getByRole('link', { name: 'Contacts', exact: true });
  await contacts.focus();
  await contacts.press('Enter');
  await expect(page.getByRole('heading', { name: 'Contacts', exact: true })).toBeVisible();
  await expect(page.getByText('Back to game', { exact: true })).toHaveCount(0);
  await expect(contacts).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('contacts-list').locator('li .contact-summary')).toHaveText([
    'Elias Fujimoto', 'Latest Sal Rosenwood Unavailable',
  ], { useInnerText: true });
  await expect(page.locator('app-contacts-page header')).toContainText('Pilot A');
  expect(new URL(page.url()).pathname).toBe(before.pathname.replace('left:game-main', 'left:contacts'));
  expect(new URL(page.url()).hash).toBe('#contacts-check');
  await page.getByRole('button', { name: 'Viewer', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(before.pathname.replace('left:game-main', 'left:viewer'));
  expect(new URL(page.url()).hash).toBe(before.hash);
  await menu.locator('.pin-toggle').click();
  await expect(menu).toHaveClass(/is-keep-mini/);
  await open.focus();
  await open.press('Enter');
  await expect(menu).toHaveClass(/is-keep-mini/);
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await contacts.click();
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(2);
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[0].characterId).toBe(CONTACT_CHARACTER_A);
  expect(requests[1].correlationId).not.toBe(requests[0].correlationId);
});

test('searches all saved contacts, retries load-more safely, and refreshes instead of fabricating empty results', async ({ page }) => {
  const controls = await setupContactsTest(page);
  const entries: Contact[] = Array.from({ length: 12 }, (_, index) =>
    savedContact(`npc-${index}`, `Contact ${String(index + 1).padStart(2, '0')}`));
  let failMore = true;
  controls.respondWith((request) => {
    if (request.offset && failMore) {
      failMore = false;
      return contactsFailure(request, 'internal-error');
    }
    return contactsResponse(request, entries);
  });
  await joinContactsCharacter(page, 'Pilot A');
  await openMessageCenterContacts(page);
  const rows = page.getByTestId('contacts-list').locator('li');
  await expect(rows).toHaveCount(10);
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await expect(page.getByTestId('contacts-more-error')).toContainText('could not be loaded');
  await expect(rows).toHaveCount(10);
  await page.getByRole('button', { name: 'Retry loading more', exact: true }).click();
  await expect(rows).toHaveCount(12);
  expect(controls.requests[1].offset).toBe(10);
  expect(controls.requests[2].offset).toBe(10);
  expect(controls.requests[1].correlationId).not.toBe(controls.requests[2].correlationId);
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill('Contact 12');
  await expect(rows.locator('.contact-summary')).toHaveText(['Contact 12']);
  await page.getByRole('searchbox', { name: 'Search contacts' }).fill('[no match]');
  await expect(page.getByTestId('contacts-no-matches')).toBeVisible();
  await expect(page.getByTestId('contacts-empty')).toHaveCount(0);
  controls.respondWith(() => null);
  const beforeRefresh = controls.requests.length;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByTestId('contacts-loading')).toBeVisible();
  await expect.poll(() => controls.requests.length).toBe(beforeRefresh + 1);
  const pending = controls.requests.at(-1)!;
  expect(pending.offset).toBe(0);
  expect(pending.search).toBe('[no match]');
  controls.mock.push('contact-list-response', contactsFailure(pending, 'internal-error'));
  await expect(page.getByTestId('contacts-error')).toBeVisible();
  await expect(page.getByTestId('contacts-empty')).toHaveCount(0);
  controls.respondWith((request) => contactsResponse(request, entries));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByTestId('contacts-no-matches')).toBeVisible();
});

test('isolates A -> B -> A and discards late successes and invalid-session replies from the first A attempt', async ({ page }) => {
  const controls = await setupContactsTest(page);
  controls.respondWith((request) => request.characterId === CONTACT_CHARACTER_A ? null : contactsResponse(request, []));
  await joinContactsCharacter(page, 'Pilot A');
  await openMessageCenterContacts(page);
  await expect.poll(() => controls.requests.length).toBe(1);
  const oldA = controls.requests[0];
  await expect(page.getByTestId('contacts-loading')).toBeVisible();
  await switchContactsCharacter(page, 'Pilot B');
  await openMessageCenterContacts(page);
  await expect(page.getByTestId('contacts-empty')).toBeVisible();
  expect(controls.requests[1].characterId).toBe(CONTACT_CHARACTER_B);
  controls.mock.push('contact-list-response', contactsResponse(oldA, CONTACT_FIXTURE));
  controls.mock.push('contact-list-response', contactsFailure(oldA, 'invalid-session'));
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => controls.requests.length).toBe(3);
  await expect(page.getByTestId('contacts-empty')).toBeVisible();
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(0);
  await switchContactsCharacter(page, 'Pilot A');
  await openMessageCenterContacts(page);
  await expect.poll(() => controls.requests.length).toBe(4);
  const newA = controls.requests[3];
  expect(newA.correlationId).not.toBe(oldA.correlationId);
  controls.mock.push('contact-list-response', contactsResponse(oldA, [savedContact('stale', 'STALE')]));
  controls.mock.push('contact-list-response', contactsResponse(newA, CONTACT_FIXTURE));
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('contacts-list')).not.toContainText('STALE');
  await expect(page.getByTestId('contacts-list')).toContainText('Elias Fujimoto');
});

test('localizes Italian states and keeps authoritative names intact across refresh, errors and search', async ({ page }) => {
  const controls = await setupContactsTest(page, 'it');
  await joinContactsCharacter(page, 'Pilot A');
  await page.getByRole('button', { name: 'Centro messaggi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Panoramica', exact: true })).toBeVisible();
  const sections = page.locator('app-message-center-nav');
  await sections.getByRole('link', { name: 'Chiamate', exact: true }).click();
  await expect(page.getByTestId('message-center-coming-soon')).toHaveCount(0);
  await expect(page.getByTestId('call-idle')).toContainText('Nessuna chiamata attiva.');
  await expect(page.getByTestId('call-log-empty')).toHaveText('Nessuna chiamata finora.');
  await sections.getByRole('link', { name: 'Ripetitori', exact: true }).click();
  await expect(page.getByTestId('message-center-coming-soon')).toContainText('velocita della luce');
  expect(controls.requests).toHaveLength(0);
  await sections.getByRole('link', { name: 'Contatti', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Contatti', exact: true })).toBeVisible();
  await expect(page.getByTestId('contacts-list')).toContainText('Latest Sal Rosenwood');
  await expect(page.getByTestId('contacts-list')).toContainText('Non disponibile');
  controls.respondWith((request) => ({
    ...contactsResponse(request, CONTACT_FIXTURE),
    contacts: [savedContact('blank', '   ')],
  }));
  await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
  await expect(page.getByTestId('contacts-error')).toContainText('dati dei contatti non validi');
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(0);
  controls.respondWith((request) => contactsResponse(request, CONTACT_FIXTURE));
  await page.getByRole('button', { name: 'Riprova', exact: true }).click();
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(2);
  await page.getByRole('searchbox', { name: 'Cerca contatti' }).fill('inesistente');
  await expect(page.getByTestId('contacts-no-matches')).toHaveText('Nessun contatto corrisponde alla ricerca.');
  controls.respondWith((request) => contactsResponse(request, []));
  await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
  await expect(page.getByTestId('contacts-empty')).toHaveText('Questo personaggio non ha ancora contatti.');
});

test('navigates forthcoming sections honestly and opens live Calls without fetching Contacts', async ({ page }) => {
  const controls = await setupContactsTest(page);
  await joinContactsCharacter(page, 'Pilot A');
  await navigateWithinSession(page, new URL(page.url()).pathname + '#message-center-check');
  const before = new URL(page.url());
  await page.getByRole('button', { name: 'Message Center', exact: true }).click();
  const overview = page.getByTestId('message-center-overview');
  await expect(overview.locator('li')).toHaveCount(5);
  await expect(overview.locator('li').first()).toContainText('Available: saved contacts');
  await expect(overview.locator('li').nth(3)).toContainText('Available: video calls with saved contacts in range');
  await expect(overview.getByText('Coming soon - not yet available', { exact: true })).toHaveCount(3);
  const sections = page.locator('app-message-center-nav');
  for (const [section, title, detail] of [
    ['inbox', 'Inbox', 'No inbox data is loaded or shown.'],
    ['sent', 'Sent', 'No sent-message data is loaded or shown.'],
    ['relays', 'Relays', 'No relay network, connectivity, or timing estimates are loaded or shown.'],
  ]) {
    await overview.getByRole('link', { name: title, exact: true }).click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(sections.getByRole('link', { name: title, exact: true })).toHaveAttribute('aria-current', 'page');
    const placeholder = page.getByTestId('message-center-coming-soon');
    await expect(placeholder).toContainText('Coming soon - not yet available');
    await expect(placeholder).toContainText(detail);
    await expect(placeholder).toContainText('No communication actions or live communication data are available.');
    await expect(placeholder.locator('button, input, textarea, audio, video, table, ul, ol')).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(before.pathname.replace('left:game-main', `left:message-center/${section}`));
    expect(new URL(page.url()).hash).toBe(before.hash);
    await expect(page.locator('app-message-center-page header')).toContainText('Pilot A');
    expect(controls.requests).toHaveLength(0);
    await sections.getByRole('link', { name: 'Overview', exact: true }).click();
    await expect(overview).toBeVisible();
  }
  await overview.getByRole('link', { name: 'Calls', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Calls', exact: true })).toBeVisible();
  await expect(page.getByTestId('message-center-coming-soon')).toHaveCount(0);
  await expect(page.getByTestId('call-idle')).toContainText('No active call. Start a video call from a saved contact in Contacts.');
  await expect(page.getByTestId('call-log-empty')).toHaveText('No calls yet.');
  expect(new URL(page.url()).pathname).toBe(before.pathname.replace('left:game-main', 'left:message-center/calls'));
  expect(new URL(page.url()).hash).toBe(before.hash);
  expect(controls.callLogRequests.at(-1)).toMatchObject({
    characterId: CONTACT_CHARACTER_A, shipId: CHARACTER_LIST_DEFAULT_SHIP.id, offset: 0, limit: 25,
  });
  expect(controls.requests).toHaveLength(0);
  await sections.getByRole('link', { name: 'Overview', exact: true }).click();
  await overview.getByRole('link', { name: 'Contacts', exact: true }).click();
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(2);
  await expect.poll(() => controls.requests.length).toBe(1);
});

test('cancels Contacts when leaving for a placeholder and rejects late replies after reopening', async ({ page }) => {
  const controls = await setupContactsTest(page);
  controls.respondWith(() => null);
  await joinContactsCharacter(page, 'Pilot A');
  await openMessageCenterContacts(page);
  await expect.poll(() => controls.requests.length).toBe(1);
  const old = controls.requests[0];
  const sections = page.locator('app-message-center-nav');
  await sections.getByRole('link', { name: 'Inbox', exact: true }).click();
  await expect(page.getByTestId('message-center-coming-soon')).toBeVisible();
  controls.mock.push('contact-list-response', contactsResponse(old, CONTACT_FIXTURE));
  controls.mock.push('contact-list-response', contactsFailure(old, 'invalid-session'));
  await expect(page.locator('app-contacts-page')).toHaveCount(0);
  await expect(page.locator('app-message-center-page')).not.toContainText('Elias Fujimoto');
  expect(controls.requests).toHaveLength(1);
  await sections.getByRole('link', { name: 'Contacts', exact: true }).click();
  await expect.poll(() => controls.requests.length).toBe(2);
  const current = controls.requests[1];
  expect(current.correlationId).not.toBe(old.correlationId);
  controls.mock.push('contact-list-response', contactsResponse(old, [savedContact('stale', 'STALE')]));
  controls.mock.push('contact-list-response', contactsFailure(old, 'invalid-session'));
  controls.mock.push('contact-list-response', contactsResponse(current, CONTACT_FIXTURE));
  await expect(page.getByTestId('contacts-list').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('contacts-list')).not.toContainText('STALE');
  await expect(page.getByTestId('contacts-error')).toHaveCount(0);
});
