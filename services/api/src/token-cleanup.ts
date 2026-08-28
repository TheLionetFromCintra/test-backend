import { type Logger } from 'pino';

import { env } from './config/env.js';
import { deleteStaleRefreshTokens } from './modules/auth/auth.repository.js';

// Отозванные держим ещё graceDays: без них обнаружение кражи перестанет работать.
const cleanupOnce = async (log: Logger): Promise<void> => {
  const deleted = await deleteStaleRefreshTokens(env.refreshTokenGraceDays);

  if (deleted > 0) {
    log.info({ deleted }, 'stale refresh tokens removed');
  }
};

export const startTokenCleanup = (log: Logger): NodeJS.Timeout => {
  void cleanupOnce(log).catch((error: unknown) => {
    log.error(error, 'token cleanup failed');
  });

  const timer = setInterval(() => {
    cleanupOnce(log).catch((error: unknown) => {
      log.error(error, 'token cleanup failed');
    });
  }, env.tokenCleanupIntervalMs);

  timer.unref();

  return timer;
};
