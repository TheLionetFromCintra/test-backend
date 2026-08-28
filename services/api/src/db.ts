import { createDb } from '@tinder/shared';

import { env } from './config/env.js';

export const { pool, query, withTransaction, close: closeDb } = createDb(env.databaseUrl);
