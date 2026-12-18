import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server.ts';

const appPromise = createApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await appPromise;
  return app(req as never, res as never);
}
