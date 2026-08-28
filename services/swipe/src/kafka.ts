import { createKafka } from '@tinder/shared';

import { env } from './config/env.js';

export const kafka = createKafka('swipe-service', env.kafkaBrokers);
