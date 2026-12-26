import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { getActiveLocaleCode } from '../i18n/locale';
import {
  CALL_QUESTION_MAX_LENGTH,
  NPC_CALL_RECOVERABLE_STATES,
  NPC_CALL_REQUEST_EVENT,
  NPC_CALL_RESPONSE_EVENT,
  isTerminalCallState,
  type CallLogEntry,
  type CommunicationsFailureReason,
  type CommunicationsScope,
  type NpcCall,
  type NpcCallAction,
  type NpcCallChoice,
  type NpcCallChoiceId,
  type NpcCallNotice,
  type NpcCallRequest,
  type NpcCallState,
} from '../model/npc-call';
import { CallLogService } from './call-log.service';
import {
  matchesCommunicationsRequest,
  validCommunicationsFailure,
  validCommunicationsSuccess,
  validNpcCall,
} from './communications-validation';
import { FirstCallProgressService } from './first-call-progress.service';
import { appLogger } from './logger';
import { SessionService } from './session.service';
import { createUuidCorrelationId } from './socket-correlation';
import { SocketService } from './socket.service';

export const NPC_CALL_POLL_INTERVAL_MS = 500;
export const NPC_CALL_REQUEST_TIMEOUT_MS = 10_000;
export const NPC_CALL_LAGGING_AFTER_MS = 5_000;
export const NPC_CALL_DIAL_ATTEMPTS = 3;
const RECOVERY_LIMIT = 25;

/** Forge call states plus client phases: dialing awaits the first dial reply; failed and ended are local outcomes. */
export type CallPhase = 'dialing' | NpcCallState | 'failed' | 'ended';
export type CallFailure = CommunicationsFailureReason | 'timeout' | 'invalid-response';
export type CallStatusKind = 'off-topic' | 'ai-unavailable' | 'turn-conflict' | 'call-ended' | 'reply-failed' | 'hang-up-failed';

export interface CallStatus {
  kind: CallStatusKind;
  reason: CallFailure | null;
}

export interface CallTarget {
  npcId: string;
  name: string;
}

export interface ActiveCall {
  callId: string;
  npcId: string;
  captainName: string;
  phase: CallPhase;
  /** Null until Forge reports this call in the current page session. */
  revision: number | null;
  distanceKm: number | null;
  oneWaySeconds: number | null;
  line: string | null;
  choices: readonly NpcCallChoice[];
  notice: NpcCallNotice | null;
  failure: CallFailure | null;
  /** The player's last delivered reply; kept in memory only, never as a transcript. */
  lastReply: string | null;
}

type Outcome =
  | { kind: 'call'; call: NpcCall }
  | { kind: 'failure'; reason: CommunicationsFailureReason }
  | { kind: 'timeout' }
  | { kind: 'invalid' };

interface Flight {
  seq: number;
  cancel: () => void;
}

type ReplyFields = Pick<NpcCallRequest, 'revision' | 'choiceId' | 'question'>;

const LIVE_PHASES: readonly CallPhase[] = ['dialing', 'connecting', 'answered', 'pending'];
/** States that prove Forge recorded an answer, which completes the first-call step. */
const ANSWERED_STATES: readonly NpcCallState[] = ['answered', 'pending', 'hung-up'];

export function isLiveCallPhase(phase: CallPhase): boolean {
  return LIVE_PHASES.includes(phase);
}

function sameScope(left: CommunicationsScope | null, right: CommunicationsScope | null): boolean {
  return left === right || (!!left && !!right && left.playerName === right.playerName &&
    left.sessionKey === right.sessionKey && left.characterId === right.characterId && left.shipId === right.shipId);
}

function scopeKey(scope: CommunicationsScope): string {
  return JSON.stringify([scope.playerName, scope.sessionKey, scope.characterId, scope.shipId]);
}

function replyStatus(reason: CommunicationsFailureReason): CallStatus {
  switch (reason) {
    case 'off-topic':
    case 'ai-unavailable':
    case 'turn-conflict':
      return { kind: reason, reason: null };
    case 'call-ended':
    case 'call-not-found':
      return { kind: 'call-ended', reason: null };
    default:
      return { kind: 'reply-failed', reason };
  }
}

/**
 * Owns the single active NPC call. Forge has no push, so the call is polled every
 * 500 ms from dial until a terminal state, independent of which panel is open.
 */
@Injectable({ providedIn: 'root' })
export class NpcCallService {
  private readonly socket = inject(SocketService);
  private readonly session = inject(SessionService);
  private readonly callLog = inject(CallLogService);
  private readonly progress = inject(FirstCallProgressService);

  private readonly state = signal<ActiveCall | null>(null);
  private readonly recovering = signal(false);
  private readonly replying = signal(false);
  private readonly hangingUpState = signal(false);
  private readonly statusState = signal<CallStatus | null>(null);
  private readonly laggingState = signal(false);
  private readonly logRevisionState = signal(0);

  /** Recovered calls stay hidden until a poll confirms they are still live. */
  readonly call = computed(() => (this.recovering() ? null : this.state()));
  readonly replyPending = this.replying.asReadonly();
  readonly hangingUp = this.hangingUpState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly lagging = this.laggingState.asReadonly();
  /** Bumped when a call is placed, first answered or ended, so call-log views can refresh. */
  readonly logRevision = this.logRevisionState.asReadonly();
  readonly active = computed(() => {
    const call = this.call();
    return !!call && isLiveCallPhase(call.phase);
  });
  readonly offline = computed(() => !this.socket.getIsConnected());
  readonly questionsEnabled = computed(() => this.socket.dialogueMode() === 'ai-assisted');
  readonly canReply = computed(() => {
    const call = this.call();
    return call?.phase === 'answered' && call.revision !== null && !this.replying() && !this.hangingUpState() &&
      !this.offline();
  });
  readonly currentScope = computed<CommunicationsScope | null>(() => {
    const playerName = this.session.getPlayerName();
    const sessionKey = this.session.getSessionKey();
    const characterId = this.session.activeCharacter()?.id;
    const shipId = this.session.activeShip()?.id;
    return playerName && sessionKey && characterId && shipId ? { playerName, sessionKey, characterId, shipId } : null;
  }, { equal: sameScope });

  private scope: CommunicationsScope | null = null;
  private flow: Flight | null = null;
  private hangUpFlight: Flight | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private sequence = 0;
  private appliedSequence = 0;
  private lastValidAt = 0;
  private dialAttempts = 0;
  private replyText: string | null = null;
  private sawUnanswered = false;
  private notified = false;
  private recoveryKey: string | null = null;
  private cancelRecovery: (() => void) | null = null;

  constructor() {
    effect(() => {
      const scope = this.currentScope();
      const connected = this.socket.getIsConnected();
      untracked(() => this.syncScope(scope, connected));
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopRecovery();
      this.clear();
    });
  }

  /** Starts a new call with a fresh callId. Forge rechecks eligibility on dial. */
  dial(target: CallTarget): boolean {
    const scope = this.currentScope();
    if (this.active() || !scope || !this.socket.getIsConnected()) return false;
    this.stopRecovery();
    this.clear();
    this.recoveryKey = scopeKey(scope);
    this.scope = scope;
    this.sawUnanswered = true;
    this.state.set({
      callId: createUuidCorrelationId(),
      npcId: target.npcId,
      captainName: target.name,
      phase: 'dialing',
      revision: null,
      distanceKm: null,
      oneWaySeconds: null,
      line: null,
      choices: [],
      notice: null,
      failure: null,
      lastReply: null,
    });
    this.startTicker();
    this.sendDial();
    return true;
  }

  reply(choiceId: NpcCallChoiceId): boolean {
    const call = this.state();
    const choice = call?.choices.find((candidate) => candidate.choiceId === choiceId);
    if (!call || !choice || call.revision === null || !this.canReply()) return false;
    return this.sendReply({ revision: call.revision, choiceId }, choice.text);
  }

  /** Optional typed question, offered only when Forge reports ai-assisted dialogue. */
  ask(question: string): boolean {
    const call = this.state();
    const text = question.trim();
    if (!call || call.revision === null || !this.canReply() || !this.questionsEnabled() || !text ||
        text.length > CALL_QUESTION_MAX_LENGTH) return false;
    return this.sendReply({ revision: call.revision, question: text }, text);
  }

  hangUp(): void {
    const call = this.call();
    if (!call || !isLiveCallPhase(call.phase) || this.hangUpFlight) return;
    this.cancelFlow();
    if (!this.socket.getIsConnected()) {
      this.end('ended', null);
      return;
    }
    this.statusState.set(null);
    this.hangingUpState.set(true);
    if (!this.send('hang-up', 'hang-up', {}, (outcome, seq) => this.onHangUpOutcome(outcome, seq))) {
      this.hangingUpState.set(false);
    }
  }

  /** Clears an ended call so the panel returns to idle. Live calls must be hung up instead. */
  dismiss(): void {
    const call = this.state();
    if (call && !isLiveCallPhase(call.phase)) this.clear();
  }

  private sendDial(): void {
    this.dialAttempts += 1;
    this.send('flow', 'dial', {}, (outcome, seq) => this.onFlowOutcome('dial', outcome, seq));
  }

  private sendPoll(): void {
    this.send('flow', 'poll', {}, (outcome, seq) => this.onFlowOutcome('poll', outcome, seq));
  }

  private sendReply(fields: ReplyFields, text: string): boolean {
    this.cancelFlow();
    this.statusState.set(null);
    this.replyText = text;
    this.replying.set(true);
    if (this.send('flow', 'reply', fields, (outcome, seq) => this.onFlowOutcome('reply', outcome, seq))) return true;
    this.replying.set(false);
    this.replyText = null;
    return false;
  }

  private buildRequest(scope: CommunicationsScope, call: ActiveCall, action: NpcCallAction, fields: ReplyFields): NpcCallRequest {
    return {
      ...scope,
      correlationId: createUuidCorrelationId(),
      requestIdentity: { operation: 'npc-call', entityType: 'contact', containerId: scope.characterId },
      action,
      callId: call.callId,
      npcId: call.npcId,
      locale: getActiveLocaleCode(),
      ...fields,
    };
  }

  private send(
    slot: 'flow' | 'hang-up',
    action: NpcCallAction,
    fields: ReplyFields,
    onOutcome: (outcome: Outcome, seq: number) => void,
  ): boolean {
    const call = this.state();
    const scope = this.scope;
    if (!call || !scope) return false;
    const request = this.buildRequest(scope, call, action, fields);
    let settled = false;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flight: Flight = {
      seq: ++this.sequence,
      cancel: () => {
        settled = true;
        clearTimeout(timer);
        unsubscribe();
      },
    };
    const settle = (outcome: Outcome) => {
      if (settled) return;
      flight.cancel();
      if (this.flow === flight) this.flow = null;
      if (this.hangUpFlight === flight) this.hangUpFlight = null;
      if (this.state()?.callId === request.callId) onOutcome(outcome, flight.seq);
    };
    unsubscribe = this.socket.on(NPC_CALL_RESPONSE_EVENT, (value: unknown) => {
      if (settled || !matchesCommunicationsRequest(value, request)) return;
      if (validCommunicationsFailure(value)) {
        settle({ kind: 'failure', reason: value.reason });
        return;
      }
      const next = value['call'];
      if (validCommunicationsSuccess(value, scope) && validNpcCall(next) && next.callId === request.callId &&
          next.npcId === request.npcId) {
        settle({ kind: 'call', call: next });
        return;
      }
      appLogger.warn(`[npc-call] Invalid ${action} response`);
      settle({ kind: 'invalid' });
    });
    timer = setTimeout(() => settle({ kind: 'timeout' }), NPC_CALL_REQUEST_TIMEOUT_MS);
    if (slot === 'flow') this.flow = flight;
    else this.hangUpFlight = flight;
    this.socket.emit(NPC_CALL_REQUEST_EVENT, request);
    return true;
  }

  private onFlowOutcome(action: 'dial' | 'poll' | 'reply', outcome: Outcome, seq: number): void {
    const call = this.state();
    if (!call || !isLiveCallPhase(call.phase)) return;
    const replyText = action === 'reply' ? this.replyText : null;
    if (action === 'reply') {
      this.replying.set(false);
      this.replyText = null;
    }
    switch (outcome.kind) {
      case 'call':
        if (this.apply(outcome.call, seq) && replyText !== null) this.patch({ lastReply: replyText });
        return;
      case 'failure':
        if (action === 'reply') this.statusState.set(replyStatus(outcome.reason));
        else if (action === 'dial') this.end('failed', outcome.reason);
        else if (outcome.reason === 'call-ended') this.end('ended', null);
        else if (outcome.reason !== 'internal-error') this.end('failed', outcome.reason);
        return;
      case 'timeout':
        // The ticker retries dials with the same callId and keeps polling.
        if (action === 'reply') this.statusState.set({ kind: 'reply-failed', reason: 'timeout' });
        return;
      case 'invalid':
        if (action === 'dial') this.end('failed', 'invalid-response');
        else if (action === 'reply') this.statusState.set({ kind: 'reply-failed', reason: 'invalid-response' });
        return;
    }
  }

  private onHangUpOutcome(outcome: Outcome, seq: number): void {
    const call = this.state();
    if (!call || !isLiveCallPhase(call.phase)) return;
    this.hangingUpState.set(false);
    if (outcome.kind === 'call') {
      this.apply(outcome.call, seq);
    } else if (outcome.kind === 'failure' && outcome.reason === 'call-ended') {
      // Already over in Forge; the next poll reports the final state.
    } else if (outcome.kind === 'failure' && outcome.reason !== 'internal-error') {
      this.end('ended', null);
    } else {
      const reason = outcome.kind === 'failure' ? outcome.reason : outcome.kind === 'timeout' ? 'timeout' : 'invalid-response';
      this.statusState.set({ kind: 'hang-up-failed', reason });
    }
  }

  /** Applies a Forge call snapshot unless it is stale for this call, sequence or revision. */
  private apply(next: NpcCall, seq: number): boolean {
    const current = this.state();
    if (!current || current.callId !== next.callId || current.npcId !== next.npcId || !isLiveCallPhase(current.phase) ||
        seq < this.appliedSequence || (current.revision !== null && next.revision < current.revision)) return false;
    this.appliedSequence = seq;
    this.lastValidAt = Date.now();
    this.laggingState.set(false);
    if (this.recovering()) {
      if (isTerminalCallState(next.state)) {
        this.clear();
        this.bumpLog();
        return false;
      }
      this.recovering.set(false);
    }
    this.state.set({
      ...current,
      phase: next.state,
      revision: next.revision,
      distanceKm: next.distanceKm,
      oneWaySeconds: next.oneWaySeconds,
      line: next.line,
      choices: next.choices,
      notice: next.notice,
      failure: null,
    });
    if (next.state === 'connecting') this.sawUnanswered = true;
    if (!this.notified && this.sawUnanswered && ANSWERED_STATES.includes(next.state)) {
      this.notified = true;
      this.progress.notifyChanged();
    }
    if (current.phase !== next.state &&
        (isTerminalCallState(next.state) || current.phase === 'dialing' || current.phase === 'connecting')) this.bumpLog();
    if (isTerminalCallState(next.state)) this.finish();
    return true;
  }

  private patch(changes: Partial<ActiveCall>): void {
    const current = this.state();
    if (current) this.state.set({ ...current, ...changes });
  }

  /** Ends the call locally when Forge cannot report a final state. */
  private end(phase: 'failed' | 'ended', failure: CallFailure | null): void {
    if (!this.state()) return;
    if (this.recovering()) {
      this.clear();
      this.bumpLog();
      return;
    }
    this.patch({ phase, failure });
    this.bumpLog();
    this.finish();
  }

  private finish(): void {
    this.stopTicker();
    this.cancelFlow();
    this.hangUpFlight?.cancel();
    this.hangUpFlight = null;
    this.hangingUpState.set(false);
    this.laggingState.set(false);
  }

  private clear(): void {
    this.finish();
    this.state.set(null);
    this.recovering.set(false);
    this.statusState.set(null);
    this.scope = null;
    this.sawUnanswered = false;
    this.notified = false;
    this.dialAttempts = 0;
    this.appliedSequence = this.sequence;
  }

  private cancelFlow(): void {
    this.flow?.cancel();
    this.flow = null;
    if (this.replying()) {
      this.replying.set(false);
      this.replyText = null;
    }
  }

  private bumpLog(): void {
    this.logRevisionState.update((revision) => revision + 1);
  }

  private startTicker(): void {
    this.stopTicker();
    this.lastValidAt = Date.now();
    this.ticker = setInterval(() => this.tick(), NPC_CALL_POLL_INTERVAL_MS);
  }

  private stopTicker(): void {
    if (this.ticker !== null) clearInterval(this.ticker);
    this.ticker = null;
  }

  private tick(): void {
    const call = this.state();
    if (!call || !isLiveCallPhase(call.phase)) {
      this.stopTicker();
      return;
    }
    this.laggingState.set(Date.now() - this.lastValidAt > NPC_CALL_LAGGING_AFTER_MS);
    if (!this.socket.getIsConnected()) {
      // Responses are lost with the connection; poll again once it returns.
      this.cancelFlow();
      return;
    }
    if (this.flow || this.hangUpFlight) return;
    if (call.phase !== 'dialing') this.sendPoll();
    else if (this.dialAttempts < NPC_CALL_DIAL_ATTEMPTS) this.sendDial();
    else this.end('failed', 'timeout');
  }

  private syncScope(scope: CommunicationsScope | null, connected: boolean): void {
    const call = this.state();
    if (call && !sameScope(this.scope, scope)) {
      const previous = this.scope;
      // A different speaker or ship cannot continue this call; release it in Forge when the session allows.
      if (previous && scope && connected && isLiveCallPhase(call.phase) &&
          previous.playerName === scope.playerName && previous.sessionKey === scope.sessionKey) {
        this.socket.emit(NPC_CALL_REQUEST_EVENT, this.buildRequest(previous, call, 'hang-up', {}));
      }
      this.clear();
    }
    if (!scope || !connected) {
      this.stopRecovery();
      return;
    }
    if (!this.state() && this.recoveryKey !== scopeKey(scope)) this.recover(scope);
  }

  /** Resumes this speaker and ship's live call after a reload, using the call log. */
  private recover(scope: CommunicationsScope): void {
    this.cancelRecovery?.();
    const key = scopeKey(scope);
    this.recoveryKey = key;
    this.cancelRecovery = this.callLog.listCalls({ ...scope, offset: 0, limit: RECOVERY_LIMIT }, (result) => {
      this.cancelRecovery = null;
      if (!result.success) {
        if (this.recoveryKey === key) this.recoveryKey = null;
        return;
      }
      if (this.state() || !sameScope(this.currentScope(), scope)) return;
      const entry = result.entries.find((candidate) => candidate.characterId === scope.characterId &&
        candidate.shipId === scope.shipId && NPC_CALL_RECOVERABLE_STATES.includes(candidate.outcome));
      if (entry) this.adopt(scope, entry);
    });
  }

  private adopt(scope: CommunicationsScope, entry: CallLogEntry): void {
    this.clear();
    this.scope = scope;
    this.recovering.set(true);
    this.sawUnanswered = entry.outcome === 'connecting';
    this.state.set({
      callId: entry.callId,
      npcId: entry.npcId,
      captainName: entry.captainName,
      phase: entry.outcome,
      revision: null,
      distanceKm: null,
      oneWaySeconds: null,
      line: null,
      choices: [],
      notice: null,
      failure: null,
      lastReply: null,
    });
    this.startTicker();
    this.sendPoll();
  }

  private stopRecovery(): void {
    this.cancelRecovery?.();
    this.cancelRecovery = null;
    this.recoveryKey = null;
  }
}
