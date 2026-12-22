import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActiveLocaleCode } from '../../i18n/locale';
import { ContactService } from '../../services/contact.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import MessageCenterPage from './message-center';

describe('MessageCenterPage', () => {
  let harness: RouterTestingHarness;
  let session: SessionService;
  const listContacts = vi.fn();
  const connect = vi.fn();
  const root = () => harness.routeNativeElement!;
  const text = () => root().textContent ?? '';
  const open = async (section = 'overview') => {
    await harness.navigateByUrl(section === 'overview' ? '/message-center' : `/message-center/${section}`, MessageCenterPage);
    harness.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    setActiveLocaleCode('en');
    listContacts.mockClear();
    connect.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(['overview', 'inbox', 'sent', 'calls', 'relays'].map((section) => ({
          path: section === 'overview' ? 'message-center' : `message-center/${section}`,
          component: MessageCenterPage,
          data: { messageCenterSection: section },
        }))),
        { provide: ContactService, useValue: { listContacts } },
        { provide: SocketService, useValue: { connect } },
      ],
    });
    session = TestBed.inject(SessionService);
    session.setSessionKey('mock-session');
    session.setPlayerName('Pilot');
    session.setActiveCharacter({ id: 'a', characterName: 'Character A' });
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    setActiveLocaleCode('en');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('distinguishes real Contacts from forthcoming sections with links, not fabricated summaries or API reads', async () => {
    await open();
    expect(text()).toContain('Character A');
    expect(text()).toContain('Contacts is available now.');
    const cards = root().querySelectorAll('[data-testid="message-center-overview"] li');
    expect(cards).toHaveLength(5);
    expect(cards[0].textContent).toContain('Available: saved contacts');
    for (const card of [...cards].slice(1)) expect(card.textContent).toContain('Coming soon - not yet available');
    expect(root().querySelectorAll('[data-testid="message-center-overview"] a')).toHaveLength(5);
    expect(root().querySelector('app-message-center-nav [aria-current="page"]')?.textContent?.trim()).toBe('Overview');
    expect(root().querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Message Center');
    expect(listContacts).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it.each([
    ['inbox', 'Inbox', 'No inbox data is loaded or shown.'],
    ['sent', 'Sent', 'No sent-message data is loaded or shown.'],
    ['calls', 'Calls', 'Voice and video calls are not yet available.'],
    ['relays', 'Relays', 'No relay network, connectivity, or timing estimates are loaded or shown.'],
  ])('renders %s honestly without communication controls, counters or requests', async (section, heading, detail) => {
    await open(section);
    expect(root().querySelector('h2')?.textContent).toBe(heading);
    const placeholder = root().querySelector('[data-testid="message-center-coming-soon"]')!;
    expect(placeholder.textContent).toContain('Coming soon - not yet available');
    expect(placeholder.textContent).toContain(detail);
    expect(placeholder.textContent).toContain('No communication actions or live communication data are available.');
    expect(placeholder.querySelector('input, textarea, button, video, audio, table, ul, ol')).toBeNull();
    expect(root().querySelector('app-message-center-nav [aria-current="page"]')?.textContent?.trim()).toBe(heading);
    expect(listContacts).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it('uses left-only section links with fragment preservation and current authoritative character context', async () => {
    await open();
    session.setActiveCharacter({ id: 'b', characterName: 'Character B' });
    harness.detectChanges();
    expect(text()).toContain('Character B');
    expect(text()).not.toContain('Character A');
    const links = harness.routeDebugElement!.queryAll(By.css('app-message-center-nav a'));
    for (const debug of links) {
      const link = debug.injector.get(RouterLink);
      expect(link.preserveFragment).toBe(true);
      expect(link.state).toEqual({ playerName: 'Pilot', joinCharacter: session.activeCharacter() });
      expect(Object.keys(link.urlTree!.root.children).sort()).toEqual(['left', 'primary']);
    }
    const contactsLink = links.find((debug) => debug.nativeElement.textContent.trim() === 'Contacts')!.injector.get(RouterLink);
    expect(contactsLink.urlTree!.root.children['left'].segments.map((segment) => segment.path)).toEqual(['contacts']);
    expect(TestBed.inject(Router).url).toBe('/message-center');
  });

  it('removes section links and contents immediately when the active character is cleared', async () => {
    await open('calls');
    session.clearActiveCharacter();
    harness.detectChanges();
    expect(text()).not.toContain('Character A');
    expect(root().querySelector('[data-testid="message-center-no-character"]')?.textContent).toContain('Select an active character');
    expect(root().querySelector('app-message-center-nav a')).toBeNull();
    expect(root().querySelectorAll('app-message-center-nav [aria-disabled="true"]')).toHaveLength(6);
    expect(root().querySelector('[data-testid="message-center-coming-soon"]')).toBeNull();
    expect(root().querySelector('button[aria-label="Message Center"]')?.hasAttribute('disabled')).toBe(true);
    expect(listContacts).not.toHaveBeenCalled();
  });

  it('localizes overview, section navigation, feature availability and future voice/video/relay descriptions', async () => {
    setActiveLocaleCode('it');
    await open();
    expect(text()).toContain('Centro messaggi');
    expect(text()).toContain('Panoramica');
    expect(text()).toContain('Disponibile: contatti salvati');
    expect(text()).toContain('In arrivo - non ancora disponibile');
    expect(text()).toContain('Contatti e gia disponibile.');
    await open('calls');
    expect(root().querySelector('h2')?.textContent).toBe('Chiamate');
    expect(text()).toContain('Le chiamate vocali e video non sono ancora disponibili.');
    await open('relays');
    expect(root().querySelector('h2')?.textContent).toBe('Ripetitori');
    expect(text()).toContain('velocita della luce');
    expect(text()).not.toContain('Coming soon');
  });
});
