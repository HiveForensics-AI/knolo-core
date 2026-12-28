// Query the mounted pack over stdio MCP and print the receipt id.
// Usage: KNOLO_MCP_CONFIG=<knolo-mcp-shared.json> node examples/windows-node-ci-pack/query.mjs
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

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
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString('utf8');
});

const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
const pending = new Map();
let nextId = 1;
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

async function callTool(name, args) {
  const result = await request('tools/call', { name, arguments: args });
  if (result.isError) throw new Error(JSON.stringify(result));
  const text = result.content?.find((part) => part.type === 'text')?.text;
  return result.structuredContent ?? JSON.parse(text);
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

  // A search produces one receipt per mount, even for a mount with no hits.
  // Select the pinned image before searching so the one exported id covers all hits.
  const pin = JSON.parse(
    readFileSync(path.join(here, 'verification/pins.json'), 'utf8')
  ).scopes.skills;
  const { results } = await callTool('knolo_verify', {});
  const matches = results.filter(
    (row) =>
      row.valid &&
      row.byteSha256 === pin.sha256 &&
      row.stateRoot === pin.stateRoot
  );
  const mount =
    matches.find((row) => row.imageId === 'skills') ??
    (matches.length === 1 ? matches[0] : undefined);
  if (!mount)
    throw new Error(
      'Mount the pinned Windows CI image once or name it "skills".'
    );

  const { imageId, stateRoot } = mount;
  const query = process.argv.slice(2).join(' ') || 'PATHEXT shim';
  const { hits, receipts } = await callTool('knolo_search', {
    query,
    imageIds: [imageId],
    limit: 3,
  });
  const receipt = receipts[0];
  const belongsToMount = (row) =>
    row.imageId === imageId && row.stateRoot === stateRoot;
  if (
    receipts.length !== 1 ||
    !belongsToMount(receipt) ||
    !receipt.receiptId.startsWith('qr_') ||
    !hits.every(
      (hit) => belongsToMount(hit) && hit.receiptId === receipt.receiptId
    )
  ) {
    throw new Error(
      'The search hits and receipt must belong to the pinned Windows CI image.'
    );
  }

  console.log(
    JSON.stringify(
      {
        query,
        imageId,
        stateRoot,
        hitCount: hits.length,
        paths: hits.map((hit) => hit.source || hit.path || hit.objectId),
        returned: hits.map(({ objectId, start, end }) => ({
          objectId,
          start,
          end,
        })),
        receiptId: receipt.receiptId,
      },
      null,
      2
    )
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (stderr) console.error(stderr.trim());
  process.exitCode = 1;
} finally {
  rl.close();
  child.kill();
}
