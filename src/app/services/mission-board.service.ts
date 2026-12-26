import { Injectable, inject } from '@angular/core';
import { locale } from '../i18n/locale';
import {
  MISSION_LIST_REQUEST_EVENT,
  MISSION_LIST_RESPONSE_EVENT,
  type MissionListRequest,
  type MissionListRequestIdentity,
  type MissionListResponse,
} from '../model/mission-list';
import { appLogger } from './logger';
import { createUuidCorrelationId, matchesBasicRequestIdentity, normalizeIdentityValue } from './socket-correlation';
import { SocketService } from './socket.service';

function buildDefaultMissionListRequestIdentity(request: MissionListRequest): MissionListRequestIdentity {
  return {
    operation: 'mission-list',
    entityType: 'mission',
    containerId: normalizeIdentityValue(request.characterId) || 'unknown-character',
  };
}

function matchesRequestIdentity(
  left: MissionListRequestIdentity | undefined,
  right: MissionListRequestIdentity | undefined,
): boolean {
  return matchesBasicRequestIdentity(left, right);
}

function isMissionListResponseForRequest(
  response: MissionListResponse,
  expectedCorrelationId: string,
  expectedRequestIdentity: MissionListRequestIdentity,
  expectedRequest: MissionListRequest,
): boolean {
  const responseCorrelationId = response.correlationId?.trim() ?? '';
  if (!responseCorrelationId || responseCorrelationId !== expectedCorrelationId) {
    return false;
  }

  if (!response.requestIdentity) {
    return false;
  }

  return matchesRequestIdentity(response.requestIdentity, expectedRequestIdentity) &&
    (!response.success || (response.playerName === expectedRequest.playerName &&
      response.characterId === expectedRequest.characterId));
}

@Injectable({ providedIn: 'root' })
/**
 * Provides mission-board list retrieval through the mission-list socket contract.
 */
export class MissionBoardService {
  private socketService = inject(SocketService);

  /**
   * Requests visible missions for the current player and returns an unsubscribe function.
   */
  listMissions(request: MissionListRequest, onResponse: (response: MissionListResponse) => void): () => void {
    const expectedCorrelationId = createUuidCorrelationId(request.correlationId);
    const expectedRequestIdentity = request.requestIdentity ?? buildDefaultMissionListRequestIdentity(request);
    const requestWithCorrelation: MissionListRequest = {
      ...request,
      correlationId: expectedCorrelationId,
      correlationSource: request.correlationSource ?? 'mission-board-service.listMissions',
      requestIdentity: expectedRequestIdentity,
    };

    const cancel = () => {
      clearTimeout(timer);
      unsubscribe();
    };
    const timer = setTimeout(() => {
      cancel();
      appLogger.warn('[mission-list] Request timed out.');
      onResponse({
        success: false,
        message: locale.game.missionBoard.errors.timeout,
        playerName: request.playerName,
        characterId: request.characterId,
        correlationId: expectedCorrelationId,
        requestIdentity: expectedRequestIdentity,
        missions: [],
      });
    }, 5000);
    const unsubscribe = this.socketService.on(MISSION_LIST_RESPONSE_EVENT, (response: MissionListResponse) => {
      if (response?.correlationId !== expectedCorrelationId) return;
      if (
        !isMissionListResponseForRequest(
          response,
          expectedCorrelationId,
          expectedRequestIdentity,
          requestWithCorrelation,
        )
      ) {
        appLogger.warn(
          `[socket-correlation] Dropping unmatched mission-list response in mission-board wrapper. responseCorrelationId=${response.correlationId ?? 'missing'} expectedCorrelationId=${expectedCorrelationId} responsePlayerName=${response.playerName ?? 'missing'} expectedPlayerName=${requestWithCorrelation.playerName} responseCharacterId=${response.characterId ?? 'missing'} expectedCharacterId=${requestWithCorrelation.characterId}`,
        );
        return;
      }

      cancel();
      const progress = response.firstCall;
      if (progress !== undefined && (
        typeof progress?.assigneeCharacterId !== 'string' || !progress.assigneeCharacterId.trim() ||
        typeof progress.encounterId !== 'string' || !progress.encounterId.trim() ||
        !['scan', 'add', 'call', 'completed'].includes(progress.objective)
      )) {
        appLogger.error('[mission-list] Invalid first call progress.');
        onResponse({
          ...response, success: false, missions: [], firstCall: undefined,
          message: locale.game.missionBoard.errors.invalidProgress,
        });
        return;
      }
      onResponse(response);
    });

    this.socketService.emit(MISSION_LIST_REQUEST_EVENT, requestWithCorrelation);
    return cancel;
  }
}
