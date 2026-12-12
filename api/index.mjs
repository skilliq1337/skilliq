import { createBackendApp } from '../dist-server/server.mjs';

let cachedAppPromise = null;

function getBackendApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createBackendApp({ serverless: true }).catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(req, res) {
  let app;
  try {
    app = await getBackendApp();
  } catch (err) {
    console.error('[api/index] Backend initialization failed:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Backend initialization failed' }));
    }
    return;
  }

  await new Promise((resolve) => {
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

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      console.error('[api/index] Response stream error:', err);
      resolve();
    };

    res.once('finish', onComplete);
    res.once('close', onComplete);
    res.once('error', onError);

    try {
      app(req, res);
    } catch (err) {
      cleanup();
      if (!settled) {
        settled = true;
        console.error('[api/index] Request dispatch error:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Internal server error' }));
        }
        resolve();
      }
    }
  });
}
