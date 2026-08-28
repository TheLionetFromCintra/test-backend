import { Kafka, logLevel } from 'kafkajs';

export const TOPIC_MATCH_CREATED = 'match-created';
export const TOPIC_SWIPE_RECORDED = 'swipe-recorded';

export const createKafka = (clientId: string, brokers: string[]): Kafka =>
  new Kafka({
    clientId,
    brokers,
    logLevel: logLevel.WARN,
    retry: { retries: 5, initialRetryTime: 300 },
  });
