import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CharacterShipBadge } from '../../component/character-ship-badge';
import { GuardedLeftMenu } from '../../component/guarded-left-menu';
import { MessageCenterNav } from '../../component/message-center-nav';
import { locale } from '../../i18n/locale';
import type { Contact, ContactListQuery, ContactListResult, ContactListSuccess } from '../../model/contact-list';
import { ContactService } from '../../services/contact.service';
import { FirstCallProgressService } from '../../services/first-call-progress.service';
import { isLiveCallPhase, NpcCallService } from '../../services/npc-call.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import { fillText, formatDistanceKm, formatSignalDelay } from './call-format';

export const CONTACTS_PAGE_SIZE = 10;
export const CONTACTS_SEARCH_DEBOUNCE_MS = 300;
const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

type ContactScope = Pick<ContactListQuery, 'playerName' | 'sessionKey' | 'characterId' | 'shipId'>;

function sameIdentity(left: ContactScope | null, right: ContactScope | null): boolean {
  return left === right || !!left && !!right && left.playerName === right.playerName &&
    left.characterId === right.characterId && left.sessionKey === right.sessionKey;
}

/** Call eligibility depends on the active ship, so a ship switch is a new scope. */
function sameScope(left: ContactScope | null, right: ContactScope | null): boolean {
  return sameIdentity(left, right) && left?.shipId === right?.shipId;
}

@Component({
  selector: 'app-contacts-page',
  templateUrl: './contacts.html',
  styleUrls: ['./contacts.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GuardedLeftMenu, CharacterShipBadge, MessageCenterNav],
})
export default class ContactsPage implements OnDestroy {
  protected readonly t = locale.game.contacts;
  private readonly session = inject(SessionService);
  private readonly socket = inject(SocketService);
  private readonly service = inject(ContactService);
  private readonly router = inject(Router);
  private readonly progress = inject(FirstCallProgressService);
  private readonly calls = inject(NpcCallService);
  protected readonly playerName = computed(() => this.session.playerName() ?? '');
  protected readonly joinCharacter = this.session.activeCharacter;
  private readonly scope = computed<ContactScope | null>(() => {
    const playerName = this.session.playerName();
    const characterId = this.session.activeCharacter()?.id;
    const sessionKey = this.session.getSessionKey();
    const shipId = this.session.activeShip()?.id;
    if (!playerName || !characterId || !sessionKey) return null;
    return shipId ? { playerName, characterId, sessionKey, shipId } : { playerName, characterId, sessionKey };
  }, { equal: sameScope });
  protected readonly searchText = signal('');
  private readonly query = signal('');
  private readonly rows = signal<Contact[]>([]);
  private readonly loadedScope = signal<ContactScope | null>(null);
  protected readonly contacts = computed(() => this.matchesScope(this.loadedScope()) ? this.rows() : []);
  protected readonly relationshipCount = signal<number | null>(null);
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly hasMore = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly moreError = signal<string | null>(null);
  protected readonly needsLogin = signal(false);
  protected readonly pageShifted = signal(false);
  protected readonly countText = computed(() => this.t.resultCount
    .replace('{shown}', String(this.contacts().length)).replace('{total}', String(this.total() ?? 0)));
  private generation = 0;
  private nextOffset = 0;
  private cancelRequest?: () => void;
  private debounce?: ReturnType<typeof setTimeout>;
  private destroyed = false;
  private previousScope: ContactScope | null = null;

  constructor() {
    effect(() => {
      const scope = this.scope();
      const connected = this.socket.getIsConnected();
      // Saved contacts and first-target progress change call eligibility.
      this.progress.contactsRevision();
      untracked(() => {
        this.clearDebounce();
        if (!sameIdentity(scope, this.previousScope)) {
          this.searchText.set('');
          this.query.set('');
        } else {
          this.query.set(this.searchText());
        }
        this.previousScope = scope;
        this.reload(scope, connected);
      });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.generation++;
    this.clearDebounce();
    this.cancelRequest?.();
  }

  protected onSearchInput(value: string): void {
    this.searchText.set(value);
    this.clearDebounce();
    // Invalidate immediately, not after debounce, so old replies cannot land while typing.
    this.reset();
    this.loading.set(true);
    this.debounce = setTimeout(() => {
      this.debounce = undefined;
      this.query.set(this.searchText());
      this.reload();
    }, CONTACTS_SEARCH_DEBOUNCE_MS);
  }

  protected refresh(): void {
    this.clearDebounce();
    this.query.set(this.searchText());
    this.socket.connect(this.socket.serverUrl);
    this.reload();
  }

  protected loadMore(): void {
    if (!this.hasMore() || this.loading() || this.loadingMore()) return;
    this.moreError.set(null);
    const scope = this.scope();
    if (scope && this.matchesScope(this.loadedScope())) this.requestPage(scope, this.nextOffset);
  }

  protected signIn(): void {
    this.session.clearSession();
    void this.router.navigate([{ outlets: { left: ['login'] } }], { preserveFragment: true });
  }

  protected inCallWith(contact: Contact): boolean {
    const call = this.calls.call();
    return !!call && call.npcId === contact.npcId && isLiveCallPhase(call.phase);
  }

  /** Only Forge marks a contact callable; dial rechecks eligibility. */
  protected canDial(contact: Contact): boolean {
    return contact.callable && !this.calls.active() && this.socket.getIsConnected() && !!this.calls.currentScope();
  }

  protected callHint(contact: Contact): string | null {
    if (!contact.callable) {
      if (!contact.callReason) return null;
      const reason = this.t.callReasons[contact.callReason];
      return contact.callReason === 'out-of-range' ? `${reason} ${this.t.messagingForthcoming}` : reason;
    }
    if (this.inCallWith(contact)) return null;
    if (!this.socket.getIsConnected()) return this.t.callOffline;
    return this.calls.active() ? this.t.callBusy : null;
  }

  protected rangeText(contact: Contact): string | null {
    if (contact.distanceKm === null || contact.oneWaySeconds === null) return null;
    return fillText(this.t.callRange, {
      distance: formatDistanceKm(contact.distanceKm),
      oneWay: formatSignalDelay(contact.oneWaySeconds, locale.game.calls.delay),
    });
  }

  protected videoCallLabel(contact: Contact): string {
    return fillText(this.t.videoCallLabel, { name: contact.name });
  }

  protected videoCall(contact: Contact): void {
    if (this.canDial(contact) && this.calls.dial({ npcId: contact.npcId, name: contact.name })) this.openCalls();
  }

  protected openCalls(): void {
    void this.router.navigate([{ outlets: { left: ['message-center', 'calls'] } }], {
      preserveFragment: true,
      state: { playerName: this.playerName(), joinCharacter: this.joinCharacter() },
    });
  }

  private matchesScope(scope: ContactScope | null): boolean {
    return !!scope && sameScope(scope, this.scope());
  }

  private reload(scope = this.scope(), connected = this.socket.getIsConnected()): void {
    this.reset();
    if (!scope) {
      this.error.set(this.t.noCharacter);
    } else if (!connected) {
      this.error.set(this.t.errors.disconnected);
    } else {
      this.requestPage(scope, 0);
    }
  }

  private reset(): void {
    this.generation++;
    this.cancelRequest?.();
    this.cancelRequest = undefined;
    this.loadedScope.set(null);
    this.rows.set([]);
    this.relationshipCount.set(null);
    this.total.set(null);
    this.hasMore.set(false);
    this.loading.set(false);
    this.loadingMore.set(false);
    this.error.set(null);
    this.moreError.set(null);
    this.needsLogin.set(false);
    this.pageShifted.set(false);
    this.nextOffset = 0;
  }

  private requestPage(scope: ContactScope, offset: number): void {
    const generation = this.generation;
    const first = offset === 0;
    (first ? this.loading : this.loadingMore).set(true);
    this.cancelRequest = this.service.listContacts(
      { ...scope, search: this.query(), offset, limit: CONTACTS_PAGE_SIZE },
      (result) => {
        if (this.destroyed || generation !== this.generation || !this.matchesScope(scope)) return;
        (first ? this.loading : this.loadingMore).set(false);
        if (!result.success) {
          (first ? this.error : this.moreError).set(this.failureMessage(result));
          this.needsLogin.set('reason' in result && result.reason === 'invalid-session');
          return;
        }
        this.loadedScope.set(scope);
        this.applyPage(result, first);
      },
    );
  }

  private applyPage(page: ContactListSuccess, first: boolean): void {
    const existing = first ? [] : this.rows();
    const merged = new Map(existing.map((contact) => [contact.npcId, contact]));
    const shifted = !first && (page.total !== this.total() || page.relationshipCount !== this.relationshipCount() ||
      page.contacts.some((contact) => merged.has(contact.npcId)));
    for (const contact of page.contacts) merged.set(contact.npcId, contact);
    this.rows.set([...merged.values()].sort((left, right) => nameOrder.compare(left.name, right.name) ||
      (left.npcId < right.npcId ? -1 : left.npcId > right.npcId ? 1 : 0)));
    this.pageShifted.set(this.pageShifted() || shifted);
    this.relationshipCount.set(page.relationshipCount);
    this.total.set(page.total);
    this.hasMore.set(page.hasMore);
    this.nextOffset = page.offset + page.limit;
    if (!first && page.hasMore && merged.size === existing.length) {
      this.moreError.set(this.t.pageChanged);
      this.hasMore.set(false);
    }
  }

  private failureMessage(result: Exclude<ContactListResult, ContactListSuccess>): string {
    return 'reason' in result
      ? this.t.errors[result.reason]
      : this.t.errors[result.clientError];
  }

  private clearDebounce(): void {
    clearTimeout(this.debounce);
    this.debounce = undefined;
  }
}
