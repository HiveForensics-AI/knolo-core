import { spawn } from 'node:child_process';
import path from 'node:path';

export const KNOLO_MCP_PACKAGE = '@knolo/mcp@0.2.6';
export const STAGEHAND_SYSTEM_PROMPT =
  'Use knolo_status to inspect pinned Knowledge Images, knolo_search to find evidence, knolo_get to read exact excerpts, and knolo_verify to check integrity. Cite receiptId values in summaries.';

/**
 * Validate and build a fail-closed stdio transport spec for @knolo/mcp.
 */
export function buildStagehandKnoloServerSpec({
  configPath,
  command = 'npx',
  binPath,
} = {}) {
  if (typeof configPath !== 'string' || !configPath.trim()) {
    throw new Error('configPath must be a non-empty string.');
  }
  const isAbs =
    path.isAbsolute(configPath) || path.posix.isAbsolute(configPath);
  if (!isAbs) {
    throw new Error('configPath must be an absolute path.');
  }
  if (typeof binPath === 'string' && binPath.trim()) {
    return {
      command: process.execPath,
      args: [binPath, '--config', configPath],
    };
  }
  return {
    command,
    args: ['-y', KNOLO_MCP_PACKAGE, '--config', configPath],
  };
}

/**
 * Build options suitable for `stagehand.agent(...)`.
 */
export function createStagehandAgentOptions({
  client,
  model = 'anthropic/claude-sonnet-4-6',
  systemPrompt = STAGEHAND_SYSTEM_PROMPT,
  mode,
} = {}) {
  if (!client || typeof client !== 'object') {
    throw new Error('A connected MCP client is required.');
  }
  return {
    model,
    ...(mode !== undefined ? { mode } : {}),
    systemPrompt,
    integrations: [client],
  };
}

/**
 * Minimal zero-dependency stdio MCP client for offline smoke verification.
 */
export class KnoloStdioMcpClient {
  #child;
  #nextId = 1;
  #pending = new Map();
  #stdoutBuf = '';
  #stderrBuf = '';
  #closed = false;

  constructor(spec, { cwd } = {}) {
    this.#child = spawn(spec.command, spec.args, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.#child.stdout.setEncoding('utf8');
    this.#child.stderr.setEncoding('utf8');
    this.#child.stdout.on('data', (chunk) => {
      this.#stdoutBuf += chunk;
      const lines = this.#stdoutBuf.split('\n');
      this.#stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        const msg = JSON.parse(trimmed);
        if (msg.id !== undefined && this.#pending.has(msg.id)) {
          const { resolve } = this.#pending.get(msg.id);
          this.#pending.delete(msg.id);
          resolve(msg);
        }
      }
    });
    this.#child.stderr.on('data', (chunk) => {
      this.#stderrBuf += chunk;
    });
    this.#child.on('exit', (code) => {
      this.#closed = true;
      for (const [, pending] of this.#pending) {
        pending.reject(
          new Error(
            `MCP server exited (code=${code}) before responding. stderr=${this.#stderrBuf}`
          )
        );
      }
      this.#pending.clear();
    });
  }

  get stderr() {
    return this.#stderrBuf;
  }

  #send(payload) {
    if (this.#closed) {
      throw new Error('MCP client is closed.');
    }
    this.#child.stdin.write(`${JSON.stringify(payload)}\n`);
  }

  request(method, params = {}, timeoutMs = 30000) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(
          new Error(
            `Timed out waiting for MCP method=${method} id=${id}. stderr=${this.#stderrBuf}`
          )
        );
      }, timeoutMs);
      this.#pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.#send({ jsonrpc: '2.0', id, method, params });
    });
  }

  async initialize(clientName = 'stagehand-smoke') {
    const resp = await this.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: clientName, version: '0.0.0' },
    });
    this.#send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    return resp;
  }

  async listTools() {
    const resp = await this.request('tools/list', {});
    return resp.result?.tools ?? [];
  }

  async callTool({ name, arguments: args = {} }) {
    const resp = await this.request('tools/call', {
      name,
      arguments: args,
    });
    if (resp.error) {
      throw new Error(`MCP tool ${name} failed: ${JSON.stringify(resp.error)}`);
    }
    return resp.result;
  }

  async close() {
    if (this.#closed) return;
    this.#closed = true;
    this.#child.stdin.end();
    this.#child.kill();
  }
}
