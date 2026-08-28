import { z } from 'zod';

export const DEFAULT_DECK_SIZE = 20;
export const MAX_DECK_SIZE = 50;

export const deckQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_DECK_SIZE).default(DEFAULT_DECK_SIZE),
});

export type DeckQuery = z.infer<typeof deckQuerySchema>;

export interface DeckCursor {
  createdAt: string;
  userId: string;
}
