/**
 * NestJS injectable service backed by pinned Knolo Knowledge Images over stdio MCP.
 * Fails closed with a structured 503-ready error on AUDIT_UNAVAILABLE / IMAGE_UNAVAILABLE.
 */
import { KnoloMcpError, withKnoloStdio } from './mcp-stdio.mjs';

export class KnoloNestService {
  constructor(configPath) {
    this.configPath = configPath;
  }
  async _run(fn) {
    try {
      return await withKnoloStdio(this.configPath, fn);
    } catch (err) {
      const code =
        err instanceof KnoloMcpError && err.code
          ? err.code
          : 'KNOLO_UNAVAILABLE';
      const wrapped = new Error('Knolo verification failed closed.');
      wrapped.status = 503;
      wrapped.code = code;
      throw wrapped;
    }
  }
  status() {
    return this._run((c) => c.status());
  }
  search(query, limit = 5) {
    return this._run((c) => c.search(query, { limit }));
  }
  verify(imageId) {
    return this._run((c) => c.verify(imageId));
  }
}
