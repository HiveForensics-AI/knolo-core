/**
 * tRPC procedure handlers backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with SERVICE_UNAVAILABLE without leaking chunk text.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function createKnoloTrpcHandlers(configPath) {
  const run = async (fn) => {
    try {
      return await withKnoloStdio(configPath, fn);
    } catch (err) {
      const code =
        err instanceof KnoloMcpError && err.code
          ? err.code
          : 'KNOLO_UNAVAILABLE';
      const wrapped = new Error('Knolo verification failed closed.');
      wrapped.trpcCode = 'SERVICE_UNAVAILABLE';
      wrapped.knoloCode = code;
      throw wrapped;
    }
  };
  return {
    status: () => run((c) => c.status()),
    search: ({ query, limit = 5, mount }) =>
      run((c) => c.search(query, { limit, mount })),
    verify: ({ imageId } = {}) => run((c) => c.verify(imageId)),
  };
}
