import { onShutdown } from '@tinder/shared';

import { buildApp } from './app.js';
import { env } from './config/env.js';

const app = await buildApp();

onShutdown(app.log, () => app.close());

try {
  await app.listen({ host: env.host, port: env.port });
} catch (err) {
  app.log.error(err, 'failed to start');
  process.exit(1);
}
