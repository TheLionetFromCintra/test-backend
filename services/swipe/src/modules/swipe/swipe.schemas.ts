import { z } from 'zod';

export const swipeBodySchema = z.object({
  targetUserId: z.uuid(),
  decision: z.enum(['like', 'pass']),
});

export type SwipeInput = z.infer<typeof swipeBodySchema>;

export interface OrderedPair {
  userA: string;
  userB: string;
  viewerIsA: boolean;
}

export const orderPair = (viewerId: string, targetId: string): OrderedPair =>
  viewerId < targetId
    ? { userA: viewerId, userB: targetId, viewerIsA: true }
    : { userA: targetId, userB: viewerId, viewerIsA: false };
