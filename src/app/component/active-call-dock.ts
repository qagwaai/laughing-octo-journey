import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { locale } from '../i18n/locale';
import { fillText } from '../page/game/call-format';
import { isLiveCallPhase, NpcCallService } from '../services/npc-call.service';
import { SessionService } from '../services/session.service';

const CALLS_IN_LEFT_OUTLET = /[(/]left:message-center\/calls(?=$|[/();?#])/;

/** Compact return/hang-up control while a call continues outside Message Center Calls. */
@Component({
  selector: 'app-active-call-dock',
  templateUrl: './active-call-dock.html',
  styleUrls: ['./active-call-dock.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveCallDock {
  protected readonly t = locale.game.calls;
  protected readonly calls = inject(NpcCallService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  private readonly onCallsPage = computed(() => CALLS_IN_LEFT_OUTLET.test(this.currentUrl()));
  protected readonly dockCall = computed(() => this.onCallsPage() ? null : this.calls.call());
  protected readonly live = computed(() => {
    const call = this.dockCall();
    return !!call && isLiveCallPhase(call.phase);
  });

  protected hangUpLabel(captain: string): string {
    return fillText(this.t.hangUpLabel, { captain });
  }

  protected returnToCall(): void {
    void this.router.navigate([{ outlets: { left: ['message-center', 'calls'] } }], {
      preserveFragment: true,
      state: { playerName: this.session.getPlayerName() ?? '', joinCharacter: this.session.activeCharacter() },
    });
  }
}
