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

export type EventParseResult<T> =
  { ok: true; data: T } | { ok: false; reason: string; issues: z.core.$ZodIssue[] };

// JSON.parse бросает на не-JSON: без этого сообщение уходит в вечный ретрай вместо DLQ.
export const parseEvent = <T>(schema: z.ZodType<T>, raw: string): EventParseResult<T> => {
  let json: unknown;

  try {
    json = JSON.parse(raw);
  } catch (error) {
    return {
      ok: false,
      reason: `invalid json: ${error instanceof Error ? error.message : String(error)}`,
      issues: [],
    };
  }

  const parsed = schema.safeParse(json);

  return parsed.success
    ? { ok: true, data: parsed.data }
    : {
        ok: false,
        reason: `malformed event: ${parsed.error.message}`,
        issues: parsed.error.issues,
      };
};
