import { SocketIOMock } from './socket-mock';

export const REGISTER_UNKNOWN_OUTCOME_RESPONSE = {
  success: false,
  message: 'Registration could not be confirmed. Please try again.',
  reason: 'outcome_unknown',
};

export function registerUnknownRegistrationOutcomeHandlers(mock: SocketIOMock): void {
  mock.on('register', () => ({
    event: 'register-response',
    data: REGISTER_UNKNOWN_OUTCOME_RESPONSE,
  }));

  mock.on('login', () => {
    throw new Error('An unconfirmed registration must not trigger login.');
  });
}
