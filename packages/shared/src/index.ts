export { createDb, type Db, type DbOptions, type PoolErrorHandler } from './db/pool.js';
export { isProduction, numeric, optional, required } from './env.js';
export { badRequest, conflict, HttpError, notFound, unauthorized } from './errors.js';
export { createKafka, TOPIC_MATCH_CREATED, TOPIC_SWIPE_RECORDED } from './kafka/client.js';
export {
  createDlqPublisher,
  type DlqPublisher,
  dlqTopic,
  type FailedMessage,
} from './kafka/dlq.js';
export {
  type EventParseResult,
  type MatchCreatedEvent,
  matchCreatedEventSchema,
  parseEvent,
  type SwipeRecordedEvent,
  swipeRecordedEventSchema,
} from './kafka/events.js';
export { createLogger, loggerOptions } from './logger.js';
export { isPermanentDataError } from './pg-errors.js';
export { rateLimitError, rateLimitKey } from './rate-limit.js';
export { onShutdown } from './shutdown.js';
