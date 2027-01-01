import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { openKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const packages = join(here, '../../packages');
const pack = join(here, 'files.v5');
const { positionals, values } = parseArgs({
  options: { receipt: { type: 'string' } },
  allowPositionals: true,
});
const [lock, command, ...extra] = positionals;
if (!lock || !command || extra.length || !/^[a-z][a-z-]*$/u.test(command)) {
  throw new Error(
    'Usage: node check.mjs <package-lock.json> <box-command> [--receipt <new-file>]'
  );
}

const entry = JSON.parse(readFileSync(lock, 'utf8')).packages?.[
  'node_modules/@knolo/box'
];
const dir = mkdtempSync(join(tmpdir(), 'knolo-box-command-'));
const env = { HOME: dir, USERPROFILE: dir };
const config = join(dir, 'knolo-mcp-shared.json');
const client = new Client({ name: 'box-command-check', version: '1.0.0' });

function run(bin, ...args) {
  return execFileSync(process.execPath, [join(packages, bin), ...args], {
    cwd: dir,
    encoding: 'utf8',
    env,
  });
}

function rebuild() {
  const cfg = join(dir, 'box.json');
  writeFileSync(
    cfg,
    JSON.stringify({
      output: dir,
      agentId: 'box',
      scopes: {
        files: { roots: [join(here, 'releases')] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  const box = 'box/bin/knolo-box.mjs';
  run(box, 'build', '--config', cfg);
  run(
    box,
    'export',
    '--config',
    cfg,
    '--license',
    'Apache-2.0',
    '--out',
    'public'
  );
  assert.ok(
    readFileSync(pack).equals(readFileSync(join(dir, 'public/files.v5'))),
    'The release records no longer match the saved pack.'
  );
}

const bundle = join(dir, 'lookup.json');

function citation(hit, version) {
  const cli = 'cli/bin/knolo.mjs';
  run(
    cli,
    'receipt',
    'export',
    hit.receiptId,
    '--redact',
    '--config',
    config,
    '--out',
    bundle
  );
  const proof = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', pack)
  );
  assert.equal(proof.ok, true);
  assert.equal(proof.integrity, 'record-and-replay');
  assert.equal(proof.decision, 'allow');
  assert.equal(proof.redactedCaller, true);
  assert.equal(proof.receiptId, hit.receiptId);
  const { receipt } = JSON.parse(readFileSync(bundle, 'utf8'));
  assert.equal(receipt.query, version);
  assert.equal(receipt.imageId, hit.imageId);
  assert.equal(receipt.queryResult.resultRoot, hit.resultRoot);
  assert.equal(receipt.stateRoot, hit.stateRoot);
  const { objectId, start, end } = hit;
  assert.deepEqual(receipt.returned, [{ objectId, start, end }]);
  const image = openKnowledgeImageV5(readFileSync(pack));
  const record = image.getObject(objectId);
  assert.ok(record);
  assert.equal(
    Buffer.from(record.bytes.subarray(start, end)).toString('utf8'),
    hit.excerpt
  );
  const cite = JSON.parse(run(cli, 'receipt', 'cite', bundle, '--pack', pack));
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.equal(cite.pack.stateRoot, hit.stateRoot);
  return cite;
}

async function check() {
  if (
    !entry ||
    entry.link ||
    typeof entry.version !== 'string' ||
    !/^\d+\.\d+\.\d+$/u.test(entry.version) ||
    !entry.integrity
  ) {
    return {
      result: 'unknown',
      reason: 'Expected a locked @knolo/box release with npm integrity.',
    };
  }
  const { version } = entry;
  rebuild();
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(packages, 'mcp/bin/knolo-mcp.mjs'), '--config', config],
      env,
    })
  );
  // Asking for the command too can match a different release that added it.
  const response = await client.callTool({
    name: 'knolo_search',
    arguments: { query: version, limit: 1 },
  });
  if (response.isError) throw new Error(JSON.stringify(response.content));
  const [hit] = response.structuredContent.hits;
  if (!hit || hit.match !== 'all')
    return { version, result: 'unknown', reason: 'No exact release record.' };
  const cite = citation(hit, version);
  const block = /```json\n([\s\S]*?)\n```/u.exec(hit.excerpt);
  assert.ok(block, 'Expected one complete command list.');
  const row = JSON.parse(block[1]);
  if (row.version !== version || row.integrity !== entry.integrity) {
    return {
      version,
      result: 'unknown',
      reason: 'The release and npm integrity must both match.',
    };
  }
  if (values.receipt !== undefined) {
    writeFileSync(values.receipt, readFileSync(bundle), { flag: 'wx' });
  }
  return {
    version,
    result: row.commands.includes(command) ? 'listed' : 'absent',
    source: hit.excerpt.split('\n').slice(0, 2),
    citation: cite,
  };
}

try {
  console.log(JSON.stringify({ command, ...(await check()) }, null, 2));
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}
