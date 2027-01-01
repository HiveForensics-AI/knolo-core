// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const file = (name) => fileURLToPath(new URL(name, import.meta.url));
const read = (name) => readFileSync(file(name), 'utf8');
const pin = JSON.parse(read('pin.json'));
const image = Buffer.from(read('skills.v5.base64'), 'base64');
assert.equal(createHash('sha256').update(image).digest('hex'), pin.sha256);
const dir = mkdtempSync(join(tmpdir(), 'award-evidence-'));
const pack = join(dir, 'skills.v5');
const config = join(dir, 'reader.json');
const cli = (...args) => execFileSync('knolo', ['receipt', ...args], {
  cwd: dir, encoding: 'utf8', timeout: 15000,
});

async function search() {
  const server = spawn('knolo-mcp', ['--config', config], { cwd: dir });
  server.stderr.pipe(process.stderr);
  const lines = createInterface({ input: server.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  const timeout = setTimeout(() => server.kill(), 20000);
  const send = (msg) => server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  async function rpc(id, method, params) {
    send({ id, method, params });
    for (;;) {
      const line = await iterator.next();
      assert.ok(!line.done, 'MCP closed before replying');
      const msg = JSON.parse(line.value);
      if (msg.id !== id) continue;
      assert.ok(!msg.error && !msg.result.isError, line.value);
      return msg.result;
    }
  }
  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2025-06-18', capabilities: {},
      clientInfo: { name: 'award-evidence', version: '1.0.0' },
    });
    send({ method: 'notifications/initialized' });
    let selected;
    const cases = [
      ['submission acknowledgment', 'Cedar'],
      ['conditional award', 'Larch'],
      ['settled deposit', 'Birch'],
      ['partial reversal', 'Willow'],
      ['quasar', null],
    ];
    for (const [i, [query, expected]] of cases.entries()) {
      const result = await rpc(i + 2, 'tools/call', {
        name: 'knolo_search', arguments: { query, imageIds: ['skills'] },
      });
      const { hits, receipts } = result.structuredContent;
      if (!expected) assert.equal(hits.length, 0);
      else {
        assert.equal(hits[0]?.imageId, 'skills');
        assert.ok(hits[0].excerpt.includes(expected), JSON.stringify(hits));
        if (expected === 'Birch') selected = receipts[0].receiptId;
      }
      console.log(query, '->', expected ?? 'no hit');
    }
    assert.match(selected, /^qr_[a-f0-9]+$/);
    return selected;
  } finally {
    clearTimeout(timeout);
    lines.close();
    server.stdin.end();
    server.kill();
  }
}

try {
  writeFileSync(pack, image);
  writeFileSync(config, JSON.stringify({
    agentId: 'reader', auditDir: join(dir, 'audit'),
    mounts: [{ id: 'skills', path: pack, ...pin, policyPath: file('policy.json'),
      principal: 'box:reader', agents: ['reader'] }],
  }));
  const id = await search();
  const fresh = join(dir, 'fresh.json');
  cli('export', id, '--config', config, '--redact', '--out', fresh);
  if (process.argv[2] === '--capture') {
    writeFileSync(file('birch.receipt.json'), readFileSync(fresh), { flag: 'wx' });
  }
  const unpack = (bundle) => JSON.parse(readFileSync(bundle, 'utf8')).receipt.queryResult;
  const published = file('birch.receipt.json');
  assert.deepEqual(unpack(fresh).hits, unpack(published).hits);
  assert.deepEqual(unpack(fresh).plan, unpack(published).plan);
  for (const bundle of [fresh, file('birch.receipt.json')]) {
    const verified = JSON.parse(cli('verify', bundle, '--pack', pack));
    assert.equal(verified.ok, true);
    assert.equal(verified.decision, 'allow');
    assert.equal(verified.redactedCaller, true);
    assert.equal(verified.stateRoot, pin.stateRoot);
    const cite = JSON.parse(cli('cite', bundle, '--pack', pack));
    assert.equal(cite.pack.byteSha256, pin.sha256);
    if (bundle !== fresh) {
      console.log('Published receipt verify', JSON.stringify(verified, null, 2));
      console.log('Published receipt cite', JSON.stringify(cite, null, 2));
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
