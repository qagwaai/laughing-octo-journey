export const INVALID_SESSION_EVENT = 'invalid-session';
export const WELCOME_EVENT = 'welcome';

export type DialogueMode = 'authored-only' | 'ai-assisted';

export interface WelcomeEvent {
  id: string;
  message: string;
  dialogueMode: DialogueMode;
}

/**
 * Socket payload indicating current session credentials are no longer valid.
 */
export interface InvalidSessionResponse {
  message: string;
}
