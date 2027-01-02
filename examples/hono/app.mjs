/**
 * Hono route registrar backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with HTTP 503 on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function registerKnoloHonoRoutes(app, configPath) {
  const failClosed = (c, err) => {
    const code =
      err instanceof KnoloMcpError && err.code ? err.code : 'KNOLO_UNAVAILABLE';
    return c.json(
      { error: code, message: 'Knolo verification failed closed.' },
      503
    );
  };
  app.get('/knolo/status', async (c) => {
    try {
      return c.json(
        await withKnoloStdio(configPath, (client) => client.status())
      );
    } catch (err) {
      return failClosed(c, err);
    }
  });
  app.get('/knolo/search', async (c) => {
    try {
      const q = (c.req.query('q') ?? '').trim();
      if (!q) return c.json({ error: 'MISSING_QUERY' }, 400);
      const limit = Number(c.req.query('limit') ?? 5);
      return c.json(
        await withKnoloStdio(configPath, (client) =>
          client.search(q, { limit })
        )
      );
    } catch (err) {
      return failClosed(c, err);
    }
  });
  app.get('/knolo/verify', async (c) => {
    try {
      const imageId = c.req.query('imageId') ?? undefined;
      return c.json(
        await withKnoloStdio(configPath, (client) => client.verify(imageId))
      );
    } catch (err) {
      return failClosed(c, err);
    }
  });
  return app;
}
