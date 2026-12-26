import { ChangeDetectionStrategy, Component, computed, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { locale } from '../../i18n/locale';
import {
  CALL_QUESTION_MAX_LENGTH,
  type CallLogEntry,
  type CallLogResult,
  type CommunicationsScope,
  type NpcCallChoiceId,
} from '../../model/npc-call';
import { CallLogService } from '../../services/call-log.service';
import { isLiveCallPhase, NpcCallService } from '../../services/npc-call.service';
import { NpcPortraitService } from '../../services/npc-portrait.service';
import { SessionService } from '../../services/session.service';
import { SocketService } from '../../services/socket.service';
import { fillText, formatCallTime, formatDistanceKm, formatSignalDelay } from './call-format';

export const CALL_LOG_PAGE_SIZE = 25;

function scopeKey(scope: CommunicationsScope | null): string | null {
  return scope ? JSON.stringify([scope.playerName, scope.sessionKey, scope.characterId, scope.shipId]) : null;
}

/** Message Center Calls section: the active simulated video call and the fleet call log. */
@Component({
  selector: 'app-calls-panel',
  templateUrl: './calls-panel.html',
  styleUrls: ['./contacts.css', './calls-panel.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
})
export class CallsPanel implements OnDestroy {
  protected readonly t = locale.game.calls;
  protected readonly calls = inject(NpcCallService);
  private readonly callLog = inject(CallLogService);
  private readonly portraits = inject(NpcPortraitService);
  private readonly session = inject(SessionService);
  private readonly socket = inject(SocketService);
  protected readonly maxQuestionLength = CALL_QUESTION_MAX_LENGTH;

  protected readonly call = this.calls.call;
  protected readonly scope = this.calls.currentScope;
  protected readonly live = computed(() => {
    const call = this.call();
    return !!call && isLiveCallPhase(call.phase);
  });
  protected readonly portraitSrc = signal<string | null>(null);
  protected readonly showPortrait = computed(() => {
    const phase = this.call()?.phase;
    return !!this.portraitSrc() && phase !== 'dialing' && phase !== 'connecting';
  });
  protected readonly phaseText = computed(() => {
    const call = this.call();
    if (!call) return '';
    const text = fillText(this.t.phases[call.phase], { captain: call.captainName });
    return call.phase === 'failed' && call.failure ? `${text} ${this.t.failures[call.failure]}` : text;
  });
  protected readonly noticeText = computed(() => {
    const notice = this.call()?.notice;
    return notice ? this.t.notices[notice] : null;
  });
  protected readonly delayText = computed(() => {
    const call = this.call();
    if (!call || call.phase === 'dialing') return null;
    const units = this.t.delay;
    if (call.oneWaySeconds === null) return isLiveCallPhase(call.phase) ? units.unknown : null;
    const delay = fillText(units.value, {
      oneWay: formatSignalDelay(call.oneWaySeconds, units),
      roundTrip: formatSignalDelay(call.oneWaySeconds * 2, units),
    });
    const text = `${units.label}: ${delay}`;
    return call.distanceKm === null ? text : `${text} (${fillText(units.distance, { distance: formatDistanceKm(call.distanceKm) })})`;
  });
  protected readonly statusText = computed(() => {
    const call = this.call();
    if (!call || !isLiveCallPhase(call.phase)) return '';
    const captain = call.captainName;
    if (this.calls.offline()) return this.t.status.offline;
    if (this.calls.replyPending()) return this.t.status.sending;
    const status = this.calls.status();
    if (status) return fillText(this.t.status[status.kind], { captain, reason: status.reason ? this.t.failures[status.reason] : '' });
    return this.calls.lagging() ? fillText(this.t.status.lagging, { captain }) : '';
  });
  protected readonly questionText = signal('');
  protected readonly remainingText = computed(() =>
    fillText(this.t.dialogue.remaining, { count: CALL_QUESTION_MAX_LENGTH - this.questionText().length }));
  protected readonly canAsk = computed(() => {
    const question = this.questionText().trim();
    return this.calls.canReply() && this.calls.questionsEnabled() && question.length > 0 &&
      question.length <= CALL_QUESTION_MAX_LENGTH;
  });
  protected readonly canCallAgain = computed(() => !this.live() && !!this.scope() && !this.calls.offline());
  protected readonly navigationState = computed(() => ({
    playerName: this.session.playerName() ?? '',
    joinCharacter: this.session.activeCharacter(),
  }));

  protected readonly entries = signal<CallLogEntry[]>([]);
  protected readonly logLoading = signal(false);
  protected readonly logLoadingMore = signal(false);
  protected readonly logHasMore = signal(false);
  protected readonly logError = signal<string | null>(null);
  protected readonly logMoreError = signal<string | null>(null);

  private portraitNpcId: string | null = null;
  private cancelPortrait?: () => void;
  private submittedQuestion: string | null = null;
  private logGeneration = 0;
  private logKey: string | null = null;
  private nextLogOffset = 0;
  private cancelLog?: () => void;
  private destroyed = false;

  constructor() {
    effect(() => {
      const npcId = this.call()?.npcId ?? null;
      const connected = this.socket.getIsConnected();
      untracked(() => this.syncPortrait(npcId, connected));
    });
    effect(() => {
      const reply = this.call()?.lastReply ?? null;
      untracked(() => {
        if (this.submittedQuestion !== null && reply === this.submittedQuestion) {
          this.submittedQuestion = null;
          this.questionText.set('');
        }
      });
    });
    effect(() => {
      const scope = this.scope();
      const connected = this.socket.getIsConnected();
      this.calls.logRevision();
      untracked(() => this.reloadLog(scope, connected));
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.logGeneration++;
    this.cancelLog?.();
    this.cancelPortrait?.();
  }

  protected reply(choiceId: NpcCallChoiceId): void {
    this.calls.reply(choiceId);
  }

  protected ask(event: Event): void {
    event.preventDefault();
    const question = this.questionText().trim();
    if (this.canAsk() && this.calls.ask(question)) this.submittedQuestion = question;
  }

  protected hangUp(): void {
    this.calls.hangUp();
  }

  protected callAgain(): void {
    const call = this.call();
    if (call && this.canCallAgain()) this.calls.dial({ npcId: call.npcId, name: call.captainName });
  }

  protected dismiss(): void {
    this.calls.dismiss();
  }

  protected portraitFailed(): void {
    this.portraitSrc.set(null);
  }

  protected refreshLog(): void {
    this.reloadLog(this.scope(), this.socket.getIsConnected());
  }

  protected loadMoreLog(): void {
    const scope = this.scope();
    if (!scope || !this.logHasMore() || this.logLoading() || this.logLoadingMore() || scopeKey(scope) !== this.logKey) return;
    this.logMoreError.set(null);
    this.requestLog(scope, this.nextLogOffset);
  }

  protected outcomeText(entry: CallLogEntry): string {
    const outcome = this.t.log.outcomes[entry.outcome];
    return entry.answeredAt ? `${outcome}, ${fillText(this.t.log.answeredAt, { time: formatCallTime(entry.answeredAt) })}` : outcome;
  }

  protected callTime(iso: string): string {
    return formatCallTime(iso);
  }

  protected fill(template: string, captain: string): string {
    return fillText(template, { captain });
  }

  private syncPortrait(npcId: string | null, connected: boolean): void {
    if (npcId !== this.portraitNpcId) {
      this.cancelPortrait?.();
      this.cancelPortrait = undefined;
      this.portraitNpcId = npcId;
      this.portraitSrc.set(null);
    }
    if (!npcId || !connected || this.portraitSrc() || this.cancelPortrait) return;
    let done = false;
    const cancel = this.portraits.loadPortrait(npcId, (src) => {
      done = true;
      this.cancelPortrait = undefined;
      if (!this.destroyed && this.portraitNpcId === npcId) this.portraitSrc.set(src);
    });
    if (!done) this.cancelPortrait = cancel;
  }

  private reloadLog(scope: CommunicationsScope | null, connected: boolean): void {
    const key = scopeKey(scope);
    this.logGeneration++;
    this.cancelLog?.();
    this.cancelLog = undefined;
    this.logLoading.set(false);
    this.logLoadingMore.set(false);
    this.logError.set(null);
    this.logMoreError.set(null);
    // Keep the visible page while refreshing the same scope so the table does not flicker.
    if (key !== this.logKey || !connected) {
      this.entries.set([]);
      this.logHasMore.set(false);
    }
    this.logKey = key;
    if (!scope) return;
    if (!connected) {
      this.logError.set(this.t.log.disconnected);
      return;
    }
    this.requestLog(scope, 0);
  }

  private requestLog(scope: CommunicationsScope, offset: number): void {
    const generation = this.logGeneration;
    const first = offset === 0;
    (first ? this.logLoading : this.logLoadingMore).set(true);
    let done = false;
    const cancel = this.callLog.listCalls({ ...scope, offset, limit: CALL_LOG_PAGE_SIZE }, (result) => {
      done = true;
      if (this.destroyed || generation !== this.logGeneration) return;
      this.cancelLog = undefined;
      (first ? this.logLoading : this.logLoadingMore).set(false);
      if (!result.success) {
        (first ? this.logError : this.logMoreError).set(this.logFailure(result));
        return;
      }
      const existing = first ? [] : this.entries();
      const seen = new Set(existing.map((entry) => entry.callId));
      this.entries.set([...existing, ...result.entries.filter((entry) => !seen.has(entry.callId))]);
      this.logHasMore.set(result.hasMore && result.entries.length > 0);
      this.nextLogOffset = offset + result.entries.length;
    });
    if (!done) this.cancelLog = cancel;
  }

  private logFailure(result: Exclude<CallLogResult, { success: true }>): string {
    return 'reason' in result ? this.t.failures[result.reason] : this.t.failures[result.clientError];
  }
}
