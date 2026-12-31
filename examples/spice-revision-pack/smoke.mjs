// SPDX-License-Identifier: Apache-2.0
import { decide } from './decision.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  copyFileSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
const here = import.meta.dirname;
const home = mkdtempSync(join(tmpdir(), 'knolo-demo-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
const bin = (name) =>
  resolve(
    here,
    '../../packages',
    name,
    'bin',
    name === 'cli' ? 'knolo.mjs' : 'knolo-' + name + '.mjs'
  );
const run = (tool, ...args) =>
  execFileSync(process.execPath, [tool, ...args], {
    env,
    cwd: home,
    encoding: 'utf8',
    timeout: 30000,
    stdio: 'pipe',
  });
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const box = (cmd, ...args) =>
  run(bin('box'), cmd, '--config', join(home, 'box.json'), ...args);
const output = join(home, 'out');
mkdirSync(join(home, 'managed'));
box(
  'init',
  '--skills',
  join(here, 'skills'),
  '--managed-skills',
  join(home, 'managed'),
  '--agent',
  'demo'
);
box('build');
box('export', '--out', output, '--license', 'Apache-2.0');
const config = join(home, '.knolo/box', 'knolo-mcp-shared.json');
const image = join(output, 'skills.v5');
const settings = read(config);
const mount = settings.mounts[0];
mount.path = image;
writeFileSync(config, JSON.stringify(settings));
const { sha256, stateRoot } = mount;
console.log(JSON.stringify({ sha256, stateRoot }));
const child = spawn(
  process.execPath,
  [process.env.MCP_BIN || bin('mcp'), '--config', config],
  { env, stdio: ['pipe', 'pipe', 'inherit'], timeout: 30000 }
);
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
let id = 0;
async function request(method, params) {
  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n'
  );
  const msg = JSON.parse((await lines.next()).value);
  assert.equal(msg.id, id);
  assert.ok(!msg.error && !msg.result.isError, JSON.stringify(msg));
  return msg.result.structuredContent;
}
try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'pack-check', version: '1' },
  });
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const { reference, cases } = read(join(here, 'cases.json'));
  // Check that ordinary wording retrieves the intended counterexample.
  const query = 'stale model revision';
  const evidence = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query, limit: 5 },
  });
  const hit = evidence.hits.find(
    (h) =>
      h.excerpt.includes('Record: ') &&
      h.excerpt.includes('"id": "spicerevisionrecord1"')
  );
  assert.ok(hit, 'expected counterexample for ' + query);
  assert.equal(hit.stateRoot, stateRoot);
  const receipt = hit.receiptId;
  assert.ok(
    evidence.receipts.some(
      (r) => r.receiptId === receipt && r.stateRoot === stateRoot
    )
  );
  console.log(query, hit.objectId, receipt);
  for (const [key, expected] of Object.entries(cases)) {
    const result = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query: key, limit: 3 },
    });
    const records = result.hits.filter((h) => h.excerpt.includes('Record: '));
    assert.equal(records.length, 1);
    const { objectId, imageId } = records[0];
    assert.equal(result.receipts[0].stateRoot, stateRoot);
    const { content } = await request('tools/call', {
      name: 'knolo_get',
      arguments: { objectId, imageId, stateRoot },
    });
    assert.deepEqual(
      JSON.parse(content.match(/^Baseline: (.+)$/m)[1]),
      reference
    );
    assert.equal(records[0].receiptId, result.receipts[0].receiptId);
    assert.equal(records[0].stateRoot, stateRoot);
    const row = JSON.parse(content.match(/^Record: (.+)$/m)[1]);
    assert.equal(row.id, key);
    assert.equal(row.revision, 'r1');
    if (key === 'spicerevisionrecord1') assert.equal(objectId, hit.objectId);
    const verdict = decide(row, reference);
    assert.equal(verdict, expected);
    console.log(key, objectId, verdict);
  }
  const cli = process.env.CLI_BIN || bin('cli');
  assert.match(receipt, /^qr_/);
  console.log(
    run(
      cli,
      'receipt',
      'export',
      receipt,
      '--config',
      config,
      '--out',
      'proof.json'
    )
  );
  if (process.argv[2]) {
    mkdirSync(process.argv[2]);
    copyFileSync(image, join(process.argv[2], 'skills.v5'));
    copyFileSync(join(home, 'proof.json'), join(process.argv[2], 'proof.json'));
  }
  const receiver = join(home, 'receiver');
  mkdirSync(receiver);
  for (const file of ['proof.json', 'skills.v5'])
    copyFileSync(
      file === 'proof.json' ? join(home, file) : image,
      join(receiver, file)
    );
  const verify = (cmd) =>
    execFileSync(
      process.execPath,
      [cli, 'receipt', cmd, 'proof.json', '--pack', 'skills.v5'],
      {
        cwd: receiver,
        env: { ...env, HOME: receiver, USERPROFILE: receiver },
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 15000,
      }
    );
  const verified = JSON.parse(verify('verify'));
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptId, receipt);
  assert.equal(verified.byteSha256, sha256);
  assert.equal(verified.stateRoot, stateRoot);
  const citation = JSON.parse(verify('cite'));
  assert.equal(citation.pack.stateRoot, stateRoot);
  assert.equal(citation.pack.byteSha256, sha256);
  console.log(JSON.stringify(verified, null, 2));
  console.log(JSON.stringify(citation, null, 2));
  const bytes = readFileSync(join(receiver, 'skills.v5'));
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(join(receiver, 'skills.v5'), bytes);
  assert.throws(
    () => verify('verify'),
    (e) =>
      e.status > 0 &&
      /sha256|digest|mismatch|integrity/i.test(e.stderr + e.stdout)
  );
  console.log('Rejected altered image');
} finally {
  child.stdin.end();
  rmSync(home, { recursive: true, force: true });
}
