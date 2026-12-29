/**
 * Koa middleware backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with HTTP 503 on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function createKnoloKoaMiddleware(configPath) {
  return async function knoloKoaMiddleware(ctx, next) {
    if (!ctx.path.startsWith('/knolo/')) return next();
    try {
      if (ctx.path === '/knolo/status') {
        ctx.body = await withKnoloStdio(configPath, (c) => c.status());
      } else if (ctx.path === '/knolo/search') {
        const q = String(ctx.query?.q ?? '').trim();
        if (!q) {
          ctx.status = 400;
          ctx.body = { error: 'MISSING_QUERY' };
          return;
        }
        ctx.body = await withKnoloStdio(configPath, (c) =>
          c.search(q, { limit: Number(ctx.query?.limit ?? 5) })
        );
      } else if (ctx.path === '/knolo/verify') {
        ctx.body = await withKnoloStdio(configPath, (c) =>
          c.verify(ctx.query?.imageId)
        );
      } else {
        return next();
      }
    } catch (err) {
      const code =
        err instanceof KnoloMcpError && err.code
          ? err.code
          : 'KNOLO_UNAVAILABLE';
      ctx.status = 503;
      ctx.body = { error: code, message: 'Knolo verification failed closed.' };
    }
  };
}
