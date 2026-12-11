// Record the receipt flow for this pack: mount the committed image over stdio
// MCP, search it, export a redacted receipt, verify and cite it, then show
// that a flipped image byte, an edited query and an edited match are rejected.
// Usage: node examples/knolo-operator-pack/verify.mjs
// Needs: @knolo/core, @knolo/cli and @knolo/mcp built.
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const dir = path.join(here, 'verification');
const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const pins = JSON.parse(readFileSync(path.join(dir, 'pins.json'), 'utf8'));
const pin = pins.scopes.skills;
const query = process.argv.slice(2).join(' ') || 'relative path absolute';

function knolo(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  return { status: result.status, out: (result.stdout + result.stderr).trim() };
}

// One search over stdio MCP, the way a host would send it.
async function runSearch(configPath, searchQuery) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const lines = readline.createInterface({ input: child.stdout });
  const waiting = new Map();
  lines.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const slot = waiting.get(message.id);
    if (!slot) return;
    waiting.delete(message.id);
    if (message.error) slot.reject(new Error(message.error.message));
    else slot.resolve(message.result);
  });
  let nextId = 1;
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(
        () => reject(new Error(`Timed out on ${method}. ${stderr}`)),
        15000
      );
      waiting.set(id, {
        resolve: (value) => (clearTimeout(timer), resolve(value)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  try {
    await send('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'knolo-operator-pack', version: '1.0.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    const result = await send('tools/call', {
      name: 'knolo_search',
      arguments: { query: searchQuery, limit: 3 },
    });
    if (result.isError) throw new Error(JSON.stringify(result));
    const found = result.structuredContent;
    if (!found.hits.length) throw new Error(`no hits for "${searchQuery}"`);
    return { receiptId: found.hits[0].receiptId, hits: found.hits };
  } finally {
    lines.close();
    child.kill();
  }
}

const work = mkdtempSync(path.join(tmpdir(), 'knolo-operator-pack-'));
try {
  const auditDir = path.join(work, 'audit');
  mkdirSync(auditDir);
  const configPath = path.join(work, 'knolo-mcp.json');
  writeFileSync(
    configPath,
    JSON.stringify({
      agentId: 'pack-reader',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: path.join(dir, 'skills.v5'),
          sha256: pin.sha256,
          stateRoot: pin.stateRoot,
          policyPath: path.join(dir, 'policy.json'),
          agents: ['pack-reader'],
          principal: 'box:reader',
        },
      ],
    })
  );

  const { receiptId, hits } = await runSearch(configPath, query);
  console.log(`query "${query}" -> ${hits.length} hit(s), ${receiptId}`);

  const image = path.join(dir, 'skills.v5');
  const bundle = path.join(dir, 'search.receipt.json');
  const exported = knolo(
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--policy',
    path.join(dir, 'policy.json'),
    '--redact',
    '--out',
    bundle
  );
  if (exported.status !== 0) throw new Error(exported.out);

  const verified = knolo('receipt', 'verify', bundle, '--pack', image);
  if (verified.status !== 0) throw new Error(verified.out);
  writeFileSync(path.join(dir, 'search.verify.json'), `${verified.out}\n`);

  const cited = knolo(
    'receipt',
    'cite',
    bundle,
    '--pack',
    image,
    '--out',
    path.join(dir, 'verified-answer.json')
  );
  if (cited.status !== 0) throw new Error(cited.out);

  const rejects = {};
  const flipped = readFileSync(image);
  flipped[flipped.length - 5] ^= 1;
  const flippedPath = path.join(work, 'flipped.v5');
  writeFileSync(flippedPath, flipped);
  rejects.imageByteFlipped = knolo(
    'receipt',
    'verify',
    bundle,
    '--pack',
    flippedPath
  );

  const original = JSON.parse(readFileSync(bundle, 'utf8'));
  const forgedQuery = structuredClone(original);
  forgedQuery.receipt.query = 'refund policy';
  const forgedQueryPath = path.join(work, 'forged-query.json');
  writeFileSync(forgedQueryPath, JSON.stringify(forgedQuery));
  rejects.queryTextEdited = knolo(
    'receipt',
    'verify',
    forgedQueryPath,
    '--pack',
    image
  );

  const forgedMatch = structuredClone(original);
  forgedMatch.receipt.match =
    forgedMatch.receipt.match === 'all' ? 'partial' : 'all';
  const forgedMatchPath = path.join(work, 'forged-match.json');
  writeFileSync(forgedMatchPath, JSON.stringify(forgedMatch));
  rejects.matchEdited = knolo(
    'receipt',
    'verify',
    forgedMatchPath,
    '--pack',
    image
  );

  const report = {};
  for (const [name, result] of Object.entries(rejects)) {
    if (result.status === 0) throw new Error(`${name} was accepted`);
    report[name] = result.out;
  }
  writeFileSync(
    path.join(dir, 'search.verify-rejected.json'),
    `${JSON.stringify({ query, receiptId, rejected: report }, null, 2)}\n`
  );
  console.log(verified.out);
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}
