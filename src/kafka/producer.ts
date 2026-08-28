import { Partitioners, type Producer } from 'kafkajs';

import { kafka } from './client.js';

let producer: Producer | null = null;

export const startProducer = async (): Promise<void> => {
  if (producer) {
    return;
  }

  const instance = kafka.producer({
    allowAutoTopicCreation: false,
    createPartitioner: Partitioners.DefaultPartitioner,
    // Публикатор работает вне HTTP-запроса, поэтому может ретраить до победного.
    // Идемпотентный producer при этом гарантирует, что ретрай не создаст дубль в топике.
    idempotent: true,
    retry: { retries: Number.MAX_SAFE_INTEGER, initialRetryTime: 300, maxRetryTime: 10_000 },
  });

  await instance.connect();
  producer = instance;
};

export const stopProducer = async (): Promise<void> => {
  if (!producer) {
    return;
  }

  await producer.disconnect();
  producer = null;
};

export interface OutboxMessage {
  topic: string;
  key: string;
  value: string;
}

export const publishBatch = async (messages: OutboxMessage[]): Promise<void> => {
  if (!producer) {
    throw new Error('Kafka producer is not started');
  }

  const byTopic = new Map<string, OutboxMessage[]>();

  for (const message of messages) {
    const bucket = byTopic.get(message.topic) ?? [];

    bucket.push(message);
    byTopic.set(message.topic, bucket);
  }

  await producer.sendBatch({
    topicMessages: [...byTopic].map(([topic, items]) => ({
      topic,
      // Ключ определяет партицию: все события одной пары попадают в одну
      // и обрабатываются строго по порядку.
      messages: items.map((item) => ({ key: item.key, value: item.value })),
    })),
  });
};
