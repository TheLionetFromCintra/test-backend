import { optional, required } from '@tinder/shared';

export const env = {
  host: optional('HOST', '0.0.0.0'),
  port: Number(optional('SWIPE_PORT', '3001')),
  databaseUrl: required('SWIPE_DATABASE_URL'),
  kafkaBrokers: required('KAFKA_BROKERS').split(','),
  jwtSecret: required('JWT_SECRET'),
} as const;
