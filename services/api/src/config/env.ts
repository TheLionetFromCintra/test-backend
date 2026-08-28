import { optional, required } from '@tinder/shared';

export const env = {
  host: optional('HOST', '0.0.0.0'),
  port: Number(optional('API_PORT', '3000')),
  databaseUrl: required('API_DATABASE_URL'),
  redisUrl: required('REDIS_URL'),
  kafkaBrokers: required('KAFKA_BROKERS').split(','),
  rateLimitMax: Number(optional('API_RATE_LIMIT_MAX', '300')),
  authRateLimitMax: Number(optional('AUTH_RATE_LIMIT_MAX', '10')),
  authRateLimitWindow: optional('AUTH_RATE_LIMIT_WINDOW', '15 minutes'),
  refreshRateLimitMax: Number(optional('REFRESH_RATE_LIMIT_MAX', '60')),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: optional('JWT_EXPIRES_IN', '15m'),
  refreshTokenTtlDays: Number(optional('REFRESH_TOKEN_TTL_DAYS', '30')),
  refreshTokenGraceDays: Number(optional('REFRESH_TOKEN_GRACE_DAYS', '30')),
  tokenCleanupIntervalMs: Number(optional('TOKEN_CLEANUP_INTERVAL_MS', '3600000')),
} as const;
