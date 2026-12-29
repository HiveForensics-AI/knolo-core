/**
 * Daytona workspace tool bridge backed by pinned Knolo Knowledge Images over stdio MCP.
 * Exposes verified retrieval tools to agents inside Daytona developer workspaces.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export function createDaytonaKnoloBridge(configPath) {
  const run = async (fn) => {
    try {
      return await withKnoloStdio(configPath, fn);
    } catch (err) {
      const code =
        err instanceof KnoloMcpError && err.code
          ? err.code
          : 'KNOLO_UNAVAILABLE';
      return {
        ok: false,
        error: code,
        message: 'Knolo verification failed closed.',
      };
    }
  };
  return {
    status: () => run((c) => c.status()),
    search: (query, limit = 5) => run((c) => c.search(query, { limit })),
    verify: (imageId) => run((c) => c.verify(imageId)),
  };
}
