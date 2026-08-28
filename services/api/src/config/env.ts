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
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: optional('JWT_EXPIRES_IN', '15m'),
} as const;
