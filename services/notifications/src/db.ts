import { createDb, createLogger } from '@tinder/shared';

import { env } from './config/env.js';

const log = createLogger('db');

export const { query, close: closeDb } = createDb(env.databaseUrl, {
  onError: (error) => {
    log.error(error, 'idle client error');
  },
});
