import { z } from 'zod';

export const matchCreatedEventSchema = z.object({
  matchId: z.string().min(1),
  users: z.tuple([z.uuid(), z.uuid()]),
  matchedAt: z.iso.datetime(),
});

export type MatchCreatedEvent = z.infer<typeof matchCreatedEventSchema>;
