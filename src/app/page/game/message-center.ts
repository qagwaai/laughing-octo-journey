import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CharacterShipBadge } from '../../component/character-ship-badge';
import { GuardedLeftMenu } from '../../component/guarded-left-menu';
import { MESSAGE_CENTER_SECTIONS, MessageCenterNav, type MessageCenterSection } from '../../component/message-center-nav';
import { locale } from '../../i18n/locale';
import { SessionService } from '../../services/session.service';
import { CallsPanel } from './calls-panel';

@Component({
  selector: 'app-message-center-page',
  templateUrl: './message-center.html',
  styleUrls: ['./contacts.css', './message-center.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, GuardedLeftMenu, CharacterShipBadge, MessageCenterNav, CallsPanel],
})
export default class MessageCenterPage {
  protected readonly t = locale.game.messageCenter;
  protected readonly contactText = locale.game.contacts;
  private readonly session = inject(SessionService);
  private readonly routeData = toSignal(inject(ActivatedRoute).data, { requireSync: true });
  protected readonly section = computed(() => {
    const id = this.routeData()['messageCenterSection'];
    const section = MESSAGE_CENTER_SECTIONS.find((candidate) => candidate.id === id);
    if (!section || section.id === 'contacts') throw new Error('Invalid Message Center section route.');
    return section;
  });
  protected readonly destinations = MESSAGE_CENTER_SECTIONS.filter((section) => section.id !== 'overview');
  protected readonly playerName = computed(() => this.session.playerName() ?? '');
  protected readonly joinCharacter = this.session.activeCharacter;
  protected readonly navigationState = computed(() => ({
    playerName: this.playerName(),
    joinCharacter: this.joinCharacter(),
  }));

  protected availability(section: MessageCenterSection): string {
    if (section === 'contacts') return this.t.contactsAvailable;
    return section === 'calls' ? this.t.callsAvailable : this.t.comingSoon;
  }
}
