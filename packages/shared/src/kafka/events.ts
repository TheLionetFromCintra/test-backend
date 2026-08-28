import { z } from 'zod';

export const matchCreatedEventSchema = z.object({
  matchId: z.string().min(1),
  users: z.tuple([z.uuid(), z.uuid()]),
  matchedAt: z.iso.datetime(),
});

export type MatchCreatedEvent = z.infer<typeof matchCreatedEventSchema>;

export const swipeRecordedEventSchema = z.object({
  viewerId: z.uuid(),
  targetId: z.uuid(),
  decision: z.enum(['like', 'pass']),
  swipedAt: z.iso.datetime(),
});

export type SwipeRecordedEvent = z.infer<typeof swipeRecordedEventSchema>;
