/**
 * Fastify plugin backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with HTTP 503 on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export async function knoloFastifyPlugin(fastify, opts = {}) {
  const configPath = opts.configPath;
  const failClosed = (reply, err) => {
    const code =
      err instanceof KnoloMcpError && err.code ? err.code : 'KNOLO_UNAVAILABLE';
    return reply
      .code(503)
      .send({ error: code, message: 'Knolo verification failed closed.' });
  };
  fastify.get('/knolo/status', async (_req, reply) => {
    try {
      return await withKnoloStdio(configPath, (c) => c.status());
    } catch (err) {
      return failClosed(reply, err);
    }
  });
  fastify.get('/knolo/search', async (req, reply) => {
    try {
      const q = String(req.query?.q ?? '').trim();
      if (!q) return reply.code(400).send({ error: 'MISSING_QUERY' });
      return await withKnoloStdio(configPath, (c) =>
        c.search(q, { limit: Number(req.query?.limit ?? 5) })
      );
    } catch (err) {
      return failClosed(reply, err);
    }
  });
  fastify.get('/knolo/verify', async (req, reply) => {
    try {
      return await withKnoloStdio(configPath, (c) =>
        c.verify(req.query?.imageId)
      );
    } catch (err) {
      return failClosed(reply, err);
    }
  });
}
