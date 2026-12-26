import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { locale } from '../i18n/locale';
import { SessionService } from '../services/session.service';

export const MESSAGE_CENTER_SECTIONS = [
  { id: 'overview', route: ['message-center'] },
  { id: 'contacts', route: ['contacts'] },
  { id: 'inbox', route: ['message-center', 'inbox'] },
  { id: 'sent', route: ['message-center', 'sent'] },
  { id: 'calls', route: ['message-center', 'calls'] },
  { id: 'relays', route: ['message-center', 'relays'] },
] as const;

export type MessageCenterSection = typeof MESSAGE_CENTER_SECTIONS[number]['id'];

@Component({
  selector: 'app-message-center-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <nav [attr.aria-label]="t.navigationLabel">
      @for (section of sections; track section.id) {
        @if (character()) {
          <a
            [routerLink]="[{ outlets: { left: section.route } }]"
            [relativeTo]="null"
            [state]="navigationState()"
            [preserveFragment]="true"
            [attr.aria-current]="section.id === activeSection() ? 'page' : null"
          >{{ t.sections[section.id].title }}</a>
        } @else {
          <span aria-disabled="true">{{ t.sections[section.id].title }}</span>
        }
      }
    </nav>
  `,
  styles: [`
    nav { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 1rem 0; }
    a, span {
      padding: 0.5rem 0.75rem;
      border: 1px solid rgba(140, 190, 255, 0.4);
      border-radius: 6px;
      color: #e8f2ff;
    }
    a[aria-current="page"] { background: #25446b; font-weight: 700; }
    a:focus-visible { outline: 2px solid #7ec1ff; outline-offset: 3px; }
    span { opacity: 0.6; }
  `],
})
export class MessageCenterNav {
  readonly activeSection = input.required<MessageCenterSection>();
  protected readonly t = locale.game.messageCenter;
  protected readonly sections = MESSAGE_CENTER_SECTIONS;
  private readonly session = inject(SessionService);
  protected readonly character = this.session.activeCharacter;
  protected readonly navigationState = computed(() => ({
    playerName: this.session.playerName() ?? '',
    joinCharacter: this.character(),
  }));
}
