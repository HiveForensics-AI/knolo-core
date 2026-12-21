#!/usr/bin/env node
/**
 * Lightweight local REST gateway over dfx canister calls.
 * Intended for Postman / curl against a local ICP deploy only.
 *
 * Env:
 *   KNOLO_CANISTER   default knolo_knowledge
 *   KNOLO_DFX_CWD    directory containing dfx.json (default: examples/icp-knowledge-canister)
 *   KNOLO_REST_PORT  default 8787
 *   DFX_BIN          default dfx
 */

import { execFileSync } from 'node:child_process';
import http from 'node:http';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const MAX_NAT32 = 0xffffffff;
const MAX_BODY_BYTES = 1024 * 1024;

export function parsePort(rawPort) {
  if (rawPort === undefined) return 8787;
  if (typeof rawPort !== 'string' || !/^\d+$/u.test(rawPort.trim())) {
    throw new Error(`Invalid KNOLO_REST_PORT: ${String(rawPort)}`);
  }
  const port = Number(rawPort.trim());
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid KNOLO_REST_PORT (must be 1..65535): ${rawPort}`);
  }
  return port;
}

export function parseSearchK(raw) {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= MAX_NAT32 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/u.test(trimmed)) return null;
    const value = Number(trimmed);
    return Number.isSafeInteger(value) && value >= 1 && value <= MAX_NAT32
      ? value
      : null;
  }
  return null;
}

export function encodeCandidText(value) {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x7f) out += `\\u{${code.toString(16)}}`;
    else out += ch;
  }
  return `${out}"`;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function defaultRunDfx(dfxBin, dfxCwd, args, { argument } = {}) {
  const env = { ...process.env };
  if (env.TERM === 'dumb') env.TERM = 'xterm-256color';

  let tempDir;
  let finalArgs = [...args];
  try {
    if (argument !== undefined) {
      tempDir = mkdtempSync(path.join(tmpdir(), 'knolo-rest-gateway-'));
      const argFile = path.join(tempDir, 'args.did');
      writeFileSync(argFile, argument, 'utf8');
      finalArgs = [...args, '--argument-file', argFile];
    }

    const output = execFileSync(dfxBin, finalArgs, {
      cwd: dfxCwd,
      encoding: 'utf8',
      env,
    });
    const trimmed = (output || '').trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return { raw: trimmed };
    }
  } finally {
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  }
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    req.on('data', (c) => {
      if (settled) return;
      totalBytes += c.length;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        reject(new HttpError(413, 'Request body exceeds 1 MiB limit'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new HttpError(400, `Invalid JSON body: ${error.message}`));
      }
    });
    req.on('error', (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function ownProp(obj, key) {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

export function createGatewayServer({
  canister = 'knolo_knowledge',
  dfxBin = 'dfx',
  dfxCwd = path.join(repoRoot, 'examples/icp-knowledge-canister'),
  port = 8787,
  runDfxImpl,
} = {}) {
  const runDfx =
    runDfxImpl ?? ((args, opts) => defaultRunDfx(dfxBin, dfxCwd, args, opts));

  function help() {
    return {
      service: 'knolo-icp-rest-gateway',
      canister,
      dfxCwd,
      endpoints: {
        'GET /health': 'Canister health()',
        'GET /info': 'Canister pack_info()',
        'GET /search?q=...&k=5': 'Canister search(q, k)',
        'POST /search': 'Body: { "q": "string", "k": 5 }',
        'POST /clear': 'Canister clear_pack() (controller identity required)',
      },
      notes: [
        'Local development only. Backed by dfx canister calls.',
        'Upload packs with knolo icp upload or the seed script, not this gateway.',
      ],
    };
  }

  return http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        return res.end();
      }

      const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
      const pathname = url.pathname.replace(/\/+$/, '') || '/';

      if (req.method === 'GET' && (pathname === '/' || pathname === '/help')) {
        return json(res, 200, help());
      }

      if (req.method === 'GET' && pathname === '/health') {
        const result = runDfx([
          'canister',
          'call',
          canister,
          'health',
          '--query',
          '--output',
          'json',
        ]);
        return json(res, 200, result);
      }

      if (req.method === 'GET' && pathname === '/info') {
        const result = runDfx([
          'canister',
          'call',
          canister,
          'pack_info',
          '--query',
          '--output',
          'json',
        ]);
        return json(res, 200, result);
      }

      if (req.method === 'GET' && pathname === '/search') {
        const q = url.searchParams.get('q') || '';
        const rawK = url.searchParams.get('k');
        const k = rawK === null ? 5 : parseSearchK(rawK);
        if (!q.trim()) {
          return json(res, 400, { error: 'Missing q query parameter' });
        }
        if (k === null) {
          return json(res, 400, {
            error: 'k must be a positive 32-bit unsigned integer',
          });
        }
        const result = runDfx(
          ['canister', 'call', canister, 'search', '--query', '--output', 'json'],
          { argument: `(${encodeCandidText(q)}, ${k} : nat32)\n` }
        );
        return json(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/search') {
        const body = await parseBody(req);
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          return json(res, 400, { error: 'Body must be a JSON object' });
        }
        const rawQ = ownProp(body, 'q');
        const rawQuery = ownProp(body, 'query');
        const q =
          typeof rawQ === 'string'
            ? rawQ
            : typeof rawQuery === 'string'
              ? rawQuery
              : '';
        const rawK = ownProp(body, 'k');
        const rawTopK = ownProp(body, 'top_k');
        const k =
          rawK === undefined && rawTopK === undefined
            ? 5
            : parseSearchK(rawK !== undefined ? rawK : rawTopK);
        if (!q.trim()) {
          return json(res, 400, { error: 'Body must include string field q' });
        }
        if (k === null) {
          return json(res, 400, {
            error: 'k must be a positive 32-bit unsigned integer',
          });
        }
        const result = runDfx(
          ['canister', 'call', canister, 'search', '--query', '--output', 'json'],
          { argument: `(${encodeCandidText(q)}, ${k} : nat32)\n` }
        );
        return json(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/clear') {
        const result = runDfx([
          'canister',
          'call',
          canister,
          'clear_pack',
          '--output',
          'json',
        ]);
        return json(res, 200, result);
      }

      return json(res, 404, {
        error: `Unknown route ${req.method} ${pathname}`,
        help: help(),
      });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message =
        error?.stderr?.toString?.() || error?.message || String(error);
      return json(res, status, { error: message.trim() });
    }
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const PORT = parsePort(process.env.KNOLO_REST_PORT);
  const CANISTER = process.env.KNOLO_CANISTER || 'knolo_knowledge';
  const DFX_BIN = process.env.DFX_BIN || 'dfx';
  const DFX_CWD =
    process.env.KNOLO_DFX_CWD ||
    path.join(repoRoot, 'examples/icp-knowledge-canister');

  if (!existsSync(path.join(DFX_CWD, 'dfx.json'))) {
    console.error(`dfx.json not found in ${DFX_CWD}`);
    process.exit(1);
  }

  const server = createGatewayServer({
    canister: CANISTER,
    dfxBin: DFX_BIN,
    dfxCwd: DFX_CWD,
    port: PORT,
  });

  server.listen(PORT, '127.0.0.1', () => {
    const runtimeDir = path.join(scriptDir, '.runtime');
    try {
      mkdirSync(runtimeDir, { recursive: true });
      writeFileSync(
        path.join(runtimeDir, 'gateway.json'),
        JSON.stringify(
          {
            baseUrl: `http://127.0.0.1:${PORT}`,
            canister: CANISTER,
            dfxCwd: DFX_CWD,
            startedAt: new Date().toISOString(),
          },
          null,
          2
        )
      );
    } catch {
      // ignore runtime write failures
    }

    console.log(`[rest-gateway] listening on http://127.0.0.1:${PORT}`);
    console.log(`[rest-gateway] canister=${CANISTER}`);
    console.log(`[rest-gateway] dfx cwd=${DFX_CWD}`);
    console.log(
      `[rest-gateway] try: curl "http://127.0.0.1:${PORT}/search?q=billing&k=5"`
    );
  });
}
