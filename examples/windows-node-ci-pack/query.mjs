// Query the mounted pack over stdio MCP and print the receipt id.
// Usage: KNOLO_MCP_CONFIG=<knolo-mcp-shared.json> node examples/windows-node-ci-pack/query.mjs
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export function extractSearchPayload(search) {
  if (!search || typeof search !== 'object') {
    throw new Error('Invalid knolo_search response.');
  }
  if (search.isError) {
    throw new Error(JSON.stringify(search));
  }
  if (
    search.structuredContent !== undefined &&
    search.structuredContent !== null &&
    typeof search.structuredContent === 'object'
  ) {
    return search.structuredContent;
  }
  const text =
    (Array.isArray(search.content) ? search.content : []).find(
      (part) => part && part.type === 'text' && typeof part.text === 'string'
    )?.text ?? '';
  if (!text.trim()) {
    throw new Error('Empty knolo_search response payload.');
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('knolo_search response payload must be a JSON object.');
    }
    return parsed;
  } catch (error) {
    throw new Error(
      `Invalid JSON in knolo_search response: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

async function main() {
  const configPath = process.env.KNOLO_MCP_CONFIG;
  if (!configPath) {
    console.error(
      'Set KNOLO_MCP_CONFIG to an absolute knolo-mcp-shared.json path.'
    );
    process.exit(1);
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repo = path.resolve(here, '../..');
  const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
  if (!existsSync(mcpBin)) {
    console.error(
      'Missing MCP binary. Run npm run build --workspace @knolo/mcp first.'
    );
    process.exit(1);
  }

  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  let closedError = null;
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  const rl = readline.createInterface({
    input: child.stdout,
    crlfDelay: Infinity,
  });
  const pending = new Map();
  let nextId = 1;

  function failAllPending(error) {
    if (!closedError) closedError = error;
    for (const [id, entry] of pending) {
      pending.delete(id);
      entry.reject(error);
    }
  }

  child.on('error', (error) => {
    failAllPending(new Error(`MCP server process error: ${error.message}`));
  });
  child.on('exit', (code, signal) => {
    const detail = signal ? `signal ${signal}` : `code ${code ?? 'unknown'}`;
    failAllPending(
      new Error(`MCP server exited before responding (${detail}).`)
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
    if (closedError) return Promise.reject(closedError);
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
      clientInfo: { name: 'windows-node-ci-pack', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );

    const query = process.argv.slice(2).join(' ') || 'PATHEXT shim';
    const search = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 3 },
    });

    const payload = extractSearchPayload(search);
    const hits = payload.hits || [];
    const receiptId =
      payload.receipts?.[0]?.receiptId || hits[0]?.receiptId || '';

    console.log(
      JSON.stringify(
        {
          query,
          hitCount: payload.hitCount,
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
    failAllPending(new Error('MCP client closed.'));
    rl.close();
    if (!child.stdin.destroyed) {
      child.stdin.end();
    }
    if (child.exitCode === null && !child.killed) {
      child.kill();
    }
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
