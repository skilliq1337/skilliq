let cachedAppPromise = null;

async function getBackendApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      let serverMod;
      try {
        serverMod = await import('../dist-server/server.mjs');
      } catch (err) {
        const importErr = new Error(
          err instanceof Error ? err.message : 'Failed to load compiled server module'
        );
        importErr.name = err instanceof Error ? err.name : 'ServerImportError';
        importErr.stage = 'import_server';
        importErr.code =
          err && typeof err === 'object' && typeof err.code === 'string'
            ? err.code
            : 'SERVER_IMPORT_FAILED';
        throw importErr;
      }

      if (typeof serverMod?.createBackendApp !== 'function') {
        const exportErr = new Error('Compiled server module is missing createBackendApp export');
        exportErr.stage = 'resolve_export';
        exportErr.code = 'SERVER_EXPORT_MISSING';
        throw exportErr;
      }

      try {
        return await serverMod.createBackendApp({ serverless: true });
      } catch (err) {
        const initErr = new Error(
          err instanceof Error ? err.message : 'Failed to create Express backend application'
        );
        initErr.name = err instanceof Error ? err.name : 'BackendCreateError';
        initErr.stage = 'create_app';
        initErr.code =
          err && typeof err === 'object' && typeof err.code === 'string'
            ? err.code
            : 'CREATE_APP_FAILED';
        throw initErr;
      }
    })().catch((err) => {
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
    const errObj = err && typeof err === 'object' ? err : {};
    const stage = typeof errObj.stage === 'string' ? errObj.stage : 'init';
    const code = typeof errObj.code === 'string' ? errObj.code : 'BACKEND_INIT_FAILED';
    console.error('[api/index] Backend initialization failed:', { stage, code, err });
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Backend initialization failed',
          stage,
          code,
        })
      );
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
