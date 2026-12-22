import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { CharacterShipBadge } from '../../component/character-ship-badge';
import { GuardedLeftMenu } from '../../component/guarded-left-menu';
import { MessageCenterNav } from '../../component/message-center-nav';
import { locale } from '../../i18n/locale';
import type { Contact, ContactListQuery, ContactListResult, ContactListSuccess } from '../../model/contact-list';
import { ContactService } from '../../services/contact.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';

export const CONTACTS_PAGE_SIZE = 10;
export const CONTACTS_SEARCH_DEBOUNCE_MS = 300;
const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

type ContactScope = Pick<ContactListQuery, 'playerName' | 'sessionKey' | 'characterId'>;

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
  protected readonly playerName = computed(() => this.session.playerName() ?? '');
  protected readonly joinCharacter = this.session.activeCharacter;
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
      untracked(() => {
        this.clearDebounce();
        if (!this.sameScope(scope, this.previousScope)) {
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

  private scope(): ContactScope | null {
    const playerName = this.session.playerName();
    const characterId = this.session.activeCharacter()?.id;
    const sessionKey = this.session.getSessionKey();
    return playerName && characterId && sessionKey ? { playerName, characterId, sessionKey } : null;
  }

  private sameScope(left: ContactScope | null, right: ContactScope | null): boolean {
    return left === right || !!left && !!right && left.playerName === right.playerName &&
      left.characterId === right.characterId && left.sessionKey === right.sessionKey;
  }

  private matchesScope(scope: ContactScope | null): boolean {
    return !!scope && this.sameScope(scope, this.scope());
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
