// Zero-dependency loopback Streamable HTTP bridge exposing a local @knolo/mcp
// stdio server to Sim Studio (which supports Streamable HTTP MCP servers only).
// Usage:
//   node examples/sim-studio-knolo/bridge.mjs --config /abs/path/knolo-mcp.json \
//     [--host 127.0.0.1] [--port 8765] [--path /mcp] [--token <secret>] \
//     [--mcp-bin /abs/path/knolo-mcp.mjs] [--max-bytes 1048576] [--timeout-ms 30000]
import { spawn } from 'node:child_process';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const defaultWorkspaceBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function parseArgs(argv) {
  const opts = {
    config: '',
    host: '127.0.0.1',
    port: 8765,
    route: '/mcp',
    token: process.env.KNOLO_BRIDGE_TOKEN ?? '',
    mcpBin: '',
    maxBytes: 1048576,
    timeoutMs: 30000,
    allowNonLoopback: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--allow-non-loopback') {
      opts.allowNonLoopback = true;
      continue;
    }
    const next = argv[i + 1];
    if (arg === '--config') {
      opts.config = next ?? '';
      i += 1;
    } else if (arg === '--host') {
      opts.host = next ?? '';
      i += 1;
    } else if (arg === '--port') {
      opts.port = Number(next);
      i += 1;
    } else if (arg === '--path') {
      opts.route = next ?? '';
      i += 1;
    } else if (arg === '--token') {
      opts.token = next ?? '';
      i += 1;
    } else if (arg === '--mcp-bin') {
      opts.mcpBin = next ?? '';
      i += 1;
    } else if (arg === '--max-bytes') {
      opts.maxBytes = Number(next);
      i += 1;
    } else if (arg === '--timeout-ms') {
      opts.timeoutMs = Number(next);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function bearerMatches(authHeader, expectedToken) {
  if (!expectedToken) return true;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const actual = Buffer.from(authHeader.slice('Bearer '.length), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        reject(Object.assign(new Error('Empty request body'), { status: 400 }));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function resolveMcpSpawn(mcpBin, configPath) {
  if (mcpBin) {
    return { command: process.execPath, args: [mcpBin, '--config', configPath] };
  }
  if (existsSync(defaultWorkspaceBin)) {
    return {
      command: process.execPath,
      args: [defaultWorkspaceBin, '--config', configPath],
    };
  }
  return {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.7', '--config', configPath],
  };
}

export async function createSimKnoloBridge(options) {
  const {
    config,
    host = '127.0.0.1',
    port = 8765,
    route = '/mcp',
    token = '',
    mcpBin = '',
    maxBytes = 1048576,
    timeoutMs = 30000,
    allowNonLoopback = false,
  } = options;

  if (!config || !existsSync(config)) {
    throw new Error(`knolo-mcp config file not found: ${config || '(missing --config)'}`);
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }
  if (!route.startsWith('/')) {
    throw new Error(`Route path must start with '/': ${route}`);
  }
  if (!LOOPBACK_HOSTS.has(host) && !allowNonLoopback) {
    throw new Error(
      `Refusing to bind non-loopback host "${host}" without --allow-non-loopback and a Bearer token.`
    );
  }
  if (!LOOPBACK_HOSTS.has(host) && !token) {
    throw new Error(
      `Refusing to bind non-loopback host "${host}" without a Bearer token (--token or KNOLO_BRIDGE_TOKEN).`
    );
  }

  const resolvedConfig = path.resolve(config);
  const spawnSpec = resolveMcpSpawn(mcpBin, resolvedConfig);
  const child = spawn(spawnSpec.command, spawnSpec.args, {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const pending = new Map();
  let nextBridgeId = 1;
  let mcpAlive = true;
  let stderrTail = '';
  const sessionId = randomUUID();

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-4096);
  });

  const rejectAllPending = (reason) => {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      pending.delete(id);
    }
  };

  child.on('exit', (code, signal) => {
    mcpAlive = false;
    rejectAllPending(
      `MCP stdio process exited (code=${code}, signal=${signal ?? 'none'})`
    );
  });
  child.on('error', (err) => {
    mcpAlive = false;
    rejectAllPending(`MCP stdio process error: ${err.message}`);
  });

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    const entry = pending.get(msg.id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(msg.id);
    entry.resolve({ ...msg, id: entry.callerId });
  });

  function sendRequest(message) {
    if (!mcpAlive) {
      return Promise.reject(new Error('MCP stdio backend is not running'));
    }
    const bridgeId = nextBridgeId++;
    const callerId = message.id;
    const outbound = { ...message, id: bridgeId };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(bridgeId);
        reject(new Error(`Timed out waiting for MCP response (${timeoutMs}ms)`));
      }, timeoutMs);
      pending.set(bridgeId, { callerId, resolve, reject, timer });
      child.stdin.write(`${JSON.stringify(outbound)}\n`);
    });
  }

  function sendNotification(message) {
    if (!mcpAlive) return false;
    child.stdin.write(`${JSON.stringify(message)}\n`);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];

    if (urlPath === '/healthz' && req.method === 'GET') {
      sendJson(res, mcpAlive ? 200 : 503, {
        ok: mcpAlive,
        bridge: 'sim-studio-knolo',
        mcpAlive,
        path: route,
      });
      return;
    }

    if (urlPath !== route) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    if (!bearerMatches(req.headers.authorization, token)) {
      sendJson(
        res,
        401,
        { error: 'Unauthorized' },
        { 'www-authenticate': 'Bearer realm="sim-studio-knolo"' }
      );
      return;
    }

    if (req.method === 'DELETE') {
      res.writeHead(204, { 'mcp-session-id': sessionId });
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed' }, { allow: 'POST, DELETE' });
      return;
    }

    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!contentType.includes('application/json')) {
      sendJson(res, 415, { error: 'Content-Type must be application/json' });
      return;
    }

    let message;
    try {
      message = await readJsonBody(req, maxBytes);
    } catch (err) {
      const status = err.status ?? 400;
      const extra = status === 413 ? { connection: 'close' } : {};
      sendJson(res, status, { error: err.message }, extra);
      return;
    }

    if (
      !message ||
      typeof message !== 'object' ||
      Array.isArray(message) ||
      message.jsonrpc !== '2.0' ||
      typeof message.method !== 'string'
    ) {
      sendJson(res, 400, {
        jsonrpc: '2.0',
        id: message?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' },
      });
      return;
    }

    const hasId = Object.prototype.hasOwnProperty.call(message, 'id') && message.id !== undefined;
    if (!hasId) {
      if (!sendNotification(message)) {
        sendJson(res, 503, { error: 'MCP backend unavailable' });
        return;
      }
      res.writeHead(202, { 'mcp-session-id': sessionId });
      res.end();
      return;
    }

    try {
      const response = await sendRequest(message);
      sendJson(res, 200, response, { 'mcp-session-id': sessionId });
    } catch (err) {
      sendJson(res, 502, {
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32000, message: err.message },
      });
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const formattedHost = host.includes(':') ? `[${host}]` : host;
  const url = `http://${formattedHost}:${actualPort}${route}`;

  const close = async () => {
    rejectAllPending('Bridge shutting down');
    rl.close();
    if (mcpAlive) {
      child.stdin.end();
      child.kill();
    }
    await new Promise((resolve) => server.close(() => resolve()));
  };

  return {
    url,
    host,
    port: actualPort,
    route,
    sessionId,
    stderr: () => stderrTail,
    isMcpAlive: () => mcpAlive,
    close,
  };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`sim-studio-knolo: ${err.message}\n`);
    process.exit(2);
  }
  createSimKnoloBridge(opts)
    .then((bridge) => {
      process.stdout.write(
        `${JSON.stringify({
          ready: true,
          url: bridge.url,
          authRequired: Boolean(opts.token),
          healthz: `http://${opts.host.includes(':') ? `[${opts.host}]` : opts.host}:${bridge.port}/healthz`,
        })}\n`
      );
      const shutdown = () => {
        bridge.close().finally(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      process.stderr.write(`sim-studio-knolo: ${err.message}\n`);
      process.exit(1);
    });
}
