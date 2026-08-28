import { redis } from '../../redis.js';
import { type DeckCursor } from './deck.schemas.js';
import { type DeckCard } from './deck.service.js';

const DECK_TTL_SECONDS = 60 * 60;
const LOCK_TTL_SECONDS = 30;

const cardsKey = (userId: string): string => `deck:${userId}:cards`;
const cursorKey = (userId: string): string => `deck:${userId}:cursor`;
const lockKey = (userId: string): string => `deck:${userId}:lock`;

export const countCachedCards = async (userId: string): Promise<number> =>
  redis.llen(cardsKey(userId));

export const pushCards = async (
  userId: string,
  cards: DeckCard[],
  cursor: DeckCursor | null,
): Promise<void> => {
  const pipeline = redis.pipeline();

  if (cards.length > 0) {
    pipeline.rpush(cardsKey(userId), ...cards.map((card) => JSON.stringify(card)));
    pipeline.expire(cardsKey(userId), DECK_TTL_SECONDS);
  }

  if (cursor) {
    pipeline.set(cursorKey(userId), JSON.stringify(cursor), 'EX', DECK_TTL_SECONDS);
  } else {
    pipeline.del(cursorKey(userId));
  }

  await pipeline.exec();
};

export const takeCards = async (userId: string, limit: number): Promise<DeckCard[]> => {
  const raw = await redis.lpop(cardsKey(userId), limit);

  if (!raw) {
    return [];
  }

  return raw.map((item) => JSON.parse(item) as DeckCard);
};

export const readCursor = async (userId: string): Promise<DeckCursor | null> => {
  const raw = await redis.get(cursorKey(userId));

  return raw === null ? null : (JSON.parse(raw) as DeckCursor);
};

export const invalidateDeck = async (userId: string): Promise<void> => {
  await redis.del(cardsKey(userId), cursorKey(userId));
};

export const acquireRefillLock = async (userId: string, token: string): Promise<boolean> => {
  const result = await redis.set(lockKey(userId), token, 'EX', LOCK_TTL_SECONDS, 'NX');

  return result === 'OK';
};

// Снимаем лок только свой: чужой мог быть взят после того, как истёк наш TTL.
export const releaseRefillLock = async (userId: string, token: string): Promise<void> => {
  await redis.eval(
    `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`,
    1,
    lockKey(userId),
    token,
  );
};
