import { createKafka } from '@tinder/shared';

import { env } from './config/env.js';

export const kafka = createKafka('api-service', env.kafkaBrokers);
