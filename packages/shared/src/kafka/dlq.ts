import { type Kafka, Partitioners, type Producer } from 'kafkajs';

export const dlqTopic = (topic: string): string => `${topic}-dlq`;

export interface FailedMessage {
  topic: string;
  partition: number;
  offset: string;
  key: string | null;
  value: string;
}

export interface DlqPublisher {
  start: () => Promise<void>;
  stop: () => Promise<void>;
  send: (message: FailedMessage, reason: string) => Promise<void>;
}

export const createDlqPublisher = (kafka: Kafka): DlqPublisher => {
  let producer: Producer | null = null;

  return {
    start: async () => {
      if (producer) {
        return;
      }

      const instance = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner });

      await instance.connect();
      producer = instance;
    },

    stop: async () => {
      await producer?.disconnect();
      producer = null;
    },

    send: async (message, reason) => {
      if (!producer) {
        throw new Error('DLQ producer is not started');
      }

      await producer.send({
        topic: dlqTopic(message.topic),
        messages: [
          {
            key: message.key,
            // Оригинал кладём как есть: разбирать его будет человек, а не код.
            value: JSON.stringify({
              reason,
              failedAt: new Date().toISOString(),
              source: {
                topic: message.topic,
                partition: message.partition,
                offset: message.offset,
              },
              payload: message.value,
            }),
          },
        ],
      });
    },
  };
};
