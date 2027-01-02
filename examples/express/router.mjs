/**
 * Express Router adapter backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with HTTP 503 on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function createKnoloExpressRouter(expressRouterFactory, configPath) {
  const router = expressRouterFactory();
  const failClosed = (res, err) => {
    const code =
      err instanceof KnoloMcpError && err.code ? err.code : 'KNOLO_UNAVAILABLE';
    res
      .status(503)
      .json({ error: code, message: 'Knolo verification failed closed.' });
  };
  router.get('/knolo/status', async (_req, res) => {
    try {
      res.json(await withKnoloStdio(configPath, (c) => c.status()));
    } catch (err) {
      failClosed(res, err);
    }
  });
  router.get('/knolo/search', async (req, res) => {
    try {
      const q = String(req.query?.q ?? '').trim();
      if (!q) return res.status(400).json({ error: 'MISSING_QUERY' });
      const limit = Number(req.query?.limit ?? 5);
      res.json(await withKnoloStdio(configPath, (c) => c.search(q, { limit })));
    } catch (err) {
      failClosed(res, err);
    }
  });
  router.get('/knolo/verify', async (req, res) => {
    try {
      const imageId = req.query?.imageId
        ? String(req.query.imageId)
        : undefined;
      res.json(await withKnoloStdio(configPath, (c) => c.verify(imageId)));
    } catch (err) {
      failClosed(res, err);
    }
  });
  return router;
}
