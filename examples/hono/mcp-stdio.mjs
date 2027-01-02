/**
 * Zero-dependency Node.js stdio JSON-RPC 2.0 client for @knolo/mcp@0.2.6.
 * Importing this module does not spawn a subprocess or call any model.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';

export const PUBLISHED_PACKAGE = '@knolo/mcp@0.2.6';
export const PROTOCOL_VERSION = '2024-11-05';

export class KnoloMcpError extends Error {
  constructor(message, code = null) {
    super(message);
    this.name = 'KnoloMcpError';
    this.code = code;
  }
}

export function resolveConfigPath(explicit) {
  const raw = (explicit ?? process.env.KNOLO_MCP_CONFIG ?? '').trim();
  if (!raw) {
    throw new Error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  }
  if (raw.includes('\0')) {
    throw new Error('KNOLO_MCP_CONFIG must not contain NUL bytes.');
  }
  if (!path.isAbsolute(raw)) {
    throw new Error('KNOLO_MCP_CONFIG must be an absolute path.');
  }
  return raw;
}

export function resolveCommand() {
  const raw = (process.env.KNOLO_MCP_COMMAND ?? 'npx').trim();
  if (!raw || raw.includes('\0')) {
    throw new Error('KNOLO_MCP_COMMAND must be a non-empty command.');
  }
  return raw;
}

export function resolveArgs() {
  const raw = process.env.KNOLO_MCP_ARGS;
  if (raw === undefined) return ['-y', PUBLISHED_PACKAGE];
  const parsed = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === 'string' && !item.includes('\0'))
  ) {
    throw new Error('KNOLO_MCP_ARGS must be a JSON array of strings.');
  }
  return [...parsed];
}

function extractErrorCode(text) {
  for (const code of [
    'AUDIT_UNAVAILABLE',
    'IMAGE_UNAVAILABLE',
    'IMAGE_INVALID',
    'PIN_MISMATCH',
    'POLICY_DENIED',
  ]) {
    if (text.includes(code)) return code;
  }
  return null;
}

function parseToolBody(result) {
  if (result?.isError || result?.is_error) {
    const text = JSON.stringify(result);
    throw new KnoloMcpError(text, extractErrorCode(text));
  }
  if (
    result?.structuredContent &&
    typeof result.structuredContent === 'object'
  ) {
    return result.structuredContent;
  }
  const text = result?.content?.[0]?.text;
  if (typeof text === 'string') {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  }
  throw new KnoloMcpError('Knolo MCP tool returned no structured body.');
}

export async function withKnoloStdio(configPath, fn) {
  const resolved = resolveConfigPath(configPath);
  const proc = spawn(
    resolveCommand(),
    [...resolveArgs(), '--config', resolved],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );

  let stdoutBuf = '';
  let stderrBuf = '';
  let nextId = 1;
  const pending = new Map();

  proc.stderr.on('data', (chunk) => {
    stderrBuf += chunk.toString('utf8');
  });
  proc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let nl;
    while ((nl = stdoutBuf.indexOf('\n')) !== -1) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) {
          const text = JSON.stringify(msg.error);
          reject(new KnoloMcpError(text, extractErrorCode(text)));
        } else {
          resolve(msg.result);
        }
      }
    }
  });
  proc.on('exit', () => {
    const msg = stderrBuf.trim() || 'Knolo MCP server closed before replying.';
    for (const { reject } of pending.values()) {
      reject(new KnoloMcpError(msg, extractErrorCode(msg)));
    }
    pending.clear();
  });

  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });

  try {
    await rpc('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'knolo-node-example', version: '1.0.0' },
    });
    proc.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
    );

    const client = {
      async listTools() {
        const res = await rpc('tools/list', {});
        return (res.tools ?? []).map((t) => t.name).sort();
      },
      async callTool(name, args) {
        return parseToolBody(
          await rpc('tools/call', { name, arguments: args })
        );
      },
      status() {
        return this.callTool('knolo_status', {});
      },
      search(query, { limit = 5, mount } = {}) {
        return this.callTool('knolo_search', {
          query,
          limit,
          ...(mount ? { mount } : {}),
        });
      },
      verify(imageId) {
        return this.callTool('knolo_verify', imageId ? { imageId } : {});
      },
    };
    return await fn(client);
  } finally {
    try {
      proc.stdin.end();
    } catch {}
    proc.kill();
  }
}
