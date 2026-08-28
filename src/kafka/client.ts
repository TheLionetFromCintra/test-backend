import { Kafka, logLevel } from 'kafkajs';

import { env } from '../config/env.js';

export const TOPIC_MATCH_CREATED = 'match-created';

export const kafka = new Kafka({
  clientId: 'tinder-backend',
  brokers: env.kafkaBrokers,
  logLevel: logLevel.WARN,
  retry: { retries: 5, initialRetryTime: 300 },
});
