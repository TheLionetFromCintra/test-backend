import '@fastify/jwt';

import { type FastifyRequest } from 'fastify';

import { unauthorized } from './errors.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string };
    user: { sub: string };
  }
}

export const authenticate = async (request: FastifyRequest): Promise<void> => {
  try {
    await request.jwtVerify();
  } catch {
    throw unauthorized('UNAUTHORIZED', 'Missing or invalid access token');
  }
};
