import { createDb } from '@tinder/shared';

import { env } from './config/env.js';

export const { query, close: closeDb } = createDb(env.databaseUrl);
