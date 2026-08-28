import { optional, required } from '@tinder/shared';

export const env = {
  host: optional('HOST', '0.0.0.0'),
  port: Number(optional('SWIPE_PORT', '3001')),
  databaseUrl: required('SWIPE_DATABASE_URL'),
  redisUrl: required('REDIS_URL'),
  kafkaBrokers: required('KAFKA_BROKERS').split(','),
  rateLimitMax: Number(optional('SWIPE_RATE_LIMIT_MAX', '300')),
  swipeRateLimitMax: Number(optional('SWIPE_ENDPOINT_RATE_LIMIT_MAX', '120')),
  outboxRetentionDays: Number(optional('OUTBOX_RETENTION_DAYS', '7')),
  outboxCleanupIntervalMs: Number(optional('OUTBOX_CLEANUP_INTERVAL_MS', '3600000')),
  jwtSecret: required('JWT_SECRET'),
} as const;
