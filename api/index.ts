import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createBackendApp } from '../server.ts';

let cachedAppPromise: Promise<Express> | null = null;

function getBackendApp(): Promise<Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = createBackendApp({ serverless: true }).catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const app = await getBackendApp();

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      res.off('finish', onComplete);
      res.off('close', onComplete);
      res.off('error', onError);
    };

    const onComplete = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    res.once('finish', onComplete);
    res.once('close', onComplete);
    res.once('error', onError);

    app(req as Parameters<Express>[0], res as Parameters<Express>[1]);
  });
}
