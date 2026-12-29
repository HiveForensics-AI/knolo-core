// Query the mounted WCAG 2.2 AA pack over stdio MCP and print the receipt id.
// Usage: KNOLO_MCP_CONFIG=<knolo-mcp.json> node examples/wcag-22-aa-pack/query.mjs [query]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const configPath = process.env.KNOLO_MCP_CONFIG;
if (!configPath) {
  console.error('Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path.');
  process.exit(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const mcpDist = path.join(repo, 'packages/mcp/dist/cli.js');
if (!existsSync(mcpBin) || !existsSync(mcpDist)) {
  console.error(
    'Missing MCP build artifacts. Run npm run build --workspace @knolo/mcp first.'
  );
  process.exit(1);
}

const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
  stdio: ['pipe', 'pipe', 'pipe'],
});
let stderr = '';
let exited = false;
let exitError = null;
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8');
});

const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
const pending = new Map();
let nextId = 1;

function failAll(error) {
  exited = true;
  exitError = exitError || error;
  for (const [id, entry] of pending) {
    pending.delete(id);
    entry.reject(error);
  }
}

child.stdin.on('error', () => {});
child.on('error', (error) => {
  failAll(error);
});
child.on('exit', (code, signal) => {
  failAll(
    new Error(
      `MCP server exited before responding (code=${code}, signal=${signal})`
    )
  );
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (message.id !== undefined && pending.has(message.id)) {
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  }
});

function request(method, params = {}) {
  if (exited) {
    return Promise.reject(
      exitError || new Error(`MCP server already exited before ${method}`)
    );
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}`));
    }, 15000);
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'wcag-22-aa-pack', version: '1.0.0' },
  });
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
  );

  const query = process.argv.slice(2).join(' ') || 'focus not obscured';
  const search = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query, limit: 3 },
  });
  if (search.isError) throw new Error(JSON.stringify(search));

  const text =
    (search.content || []).find((part) => part.type === 'text')?.text || '';
  const payload = search.structuredContent || JSON.parse(text);
  const hits = payload.hits || [];
  const receiptId =
    payload.receipts?.[0]?.receiptId || hits[0]?.receiptId || '';

  console.log(
    JSON.stringify(
      {
        query,
        hitCount: payload.hitCount ?? hits.length,
        paths: hits.map((hit) => hit.source || hit.path || hit.objectId),
        receiptId,
      },
      null,
      2
    )
  );
  if (!receiptId.startsWith('qr_')) {
    throw new Error(`Missing qr_ receipt id in ${JSON.stringify(payload)}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  rl.close();
  child.kill();
}
