/**
 * Elysia plugin registrar backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with HTTP 503 on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function registerKnoloElysiaRoutes(app, configPath) {
  const failClosed = (set, err) => {
    set.status = 503;
    const code =
      err instanceof KnoloMcpError && err.code ? err.code : 'KNOLO_UNAVAILABLE';
    return { error: code, message: 'Knolo verification failed closed.' };
  };
  return app
    .get('/knolo/status', async ({ set }) => {
      try {
        return await withKnoloStdio(configPath, (c) => c.status());
      } catch (err) {
        return failClosed(set, err);
      }
    })
    .get('/knolo/search', async ({ query, set }) => {
      try {
        const q = String(query?.q ?? '').trim();
        if (!q) {
          set.status = 400;
          return { error: 'MISSING_QUERY' };
        }
        return await withKnoloStdio(configPath, (c) =>
          c.search(q, { limit: Number(query?.limit ?? 5) })
        );
      } catch (err) {
        return failClosed(set, err);
      }
    })
    .get('/knolo/verify', async ({ query, set }) => {
      try {
        return await withKnoloStdio(configPath, (c) =>
          c.verify(query?.imageId)
        );
      } catch (err) {
        return failClosed(set, err);
      }
    });
}
