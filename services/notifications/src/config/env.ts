import { optional, required } from '@tinder/shared';

export const env = {
  databaseUrl: required('API_DATABASE_URL'),
  kafkaBrokers: required('KAFKA_BROKERS').split(','),
  kafkaGroupId: optional('KAFKA_GROUP_ID', 'notification-service'),
} as const;
