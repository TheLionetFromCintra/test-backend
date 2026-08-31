import { numeric, optional, required } from '@tinder/shared';

export const env = {
  host: optional('HOST', '0.0.0.0'),
  port: numeric('SWIPE_PORT', 3001),
  databaseUrl: required('SWIPE_DATABASE_URL'),
  redisUrl: required('REDIS_URL'),
  kafkaBrokers: required('KAFKA_BROKERS').split(','),
  rateLimitMax: numeric('SWIPE_RATE_LIMIT_MAX', 300),
  swipeRateLimitMax: numeric('SWIPE_ENDPOINT_RATE_LIMIT_MAX', 120),
  outboxRetentionDays: numeric('OUTBOX_RETENTION_DAYS', 7),
  outboxCleanupIntervalMs: numeric('OUTBOX_CLEANUP_INTERVAL_MS', 3600000),
  jwtSecret: required('JWT_SECRET'),
} as const;
