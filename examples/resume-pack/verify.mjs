import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnoloMcp } from '@knolo/mcp';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const home = mkdtempSync(join(tmpdir(), 'knolo-resume-'));
const out = process.argv[2] ? resolve(process.argv[2]) : join(home, 'export');
const pack = join(out, 'skills.v5');
const recorded = join(here, 'search.receipt.json');

function run(bin, ...args) {
  return execFileSync(
    process.execPath,
    [join(root, 'packages', bin), ...args],
    {
      cwd: home,
      env: { ...process.env, HOME: home, USERPROFILE: home },
      encoding: 'utf8',
      stdio: 'pipe',
    }
  );
}

function build() {
  const config = join(home, 'box.config.json');
  const box = (action, ...args) =>
    run('box/bin/knolo-box.mjs', action, '--config', config, ...args);
  mkdirSync(join(home, 'managed'));
  mkdirSync(out);
  box(
    'init',
    '--skills',
    join(here, 'skills'),
    '--managed-skills',
    join(home, 'managed'),
    '--agent',
    'publisher'
  );
  box('build');
  return JSON.parse(box('export', '--out', out, '--license', 'Apache-2.0'))
    .images[0];
}

async function search({ sha256, stateRoot }) {
  const config = {
    agentId: 'reader',
    auditDir: join(home, 'audit'),
    mounts: [
      {
        id: 'skills',
        path: pack,
        sha256,
        stateRoot,
        policyPath: join(home, '.knolo', 'box', 'policy.json'),
        agents: ['reader'],
        principal: 'box:reader',
      },
    ],
  };
  writeFileSync(join(home, 'mcp.json'), JSON.stringify(config));
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'resume-demo', version: '1.0.0' });
  const [reader, publisher] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(reader), server.connect(publisher)]);
    let receiptId;
    for (const query of [
      'replacement candidate',
      'error page',
      'truncated suffix',
    ]) {
      const result = await client.callTool({
        name: 'knolo_search',
        arguments: { query, limit: 1 },
      });
      assert.ok(!result.isError, JSON.stringify(result.content));
      const { hits, receipts } = result.structuredContent;
      assert.ok(hits[0]?.excerpt.includes(query), JSON.stringify(hits));
      if (query === 'truncated suffix') receiptId = receipts[0].receiptId;
    }
    return receiptId;
  } finally {
    await client.close();
    await server.close();
  }
}

// A single identity-coded suffix and a known strong ETag. Matching headers
// only make bytes a candidate. The receipt checks the assembled image.
function candidate(prefix, total, { status, range, tag, body }) {
  if (status === 200 && body.length === total) return body;
  if (status === 416 && range === `bytes */${total}` && prefix.length === total)
    return prefix;
  if (
    status === 206 &&
    tag === '"edition-1"' &&
    range === `bytes ${prefix.length}-${total - 1}/${total}` &&
    prefix.length < total &&
    prefix.length + body.length === total
  )
    return Buffer.concat([prefix, body]);
  return null;
}

const receipt = (...args) =>
  JSON.parse(run('cli/bin/knolo.mjs', 'receipt', ...args));

function replay() {
  const bytes = readFileSync(pack);
  const total = bytes.length;
  const prefix = bytes.subarray(0, 300);
  const partial = {
    status: 206,
    tag: '"edition-1"',
    body: bytes.subarray(300),
    range: `bytes 300-${total - 1}/${total}`,
  };
  const resume = (changes) =>
    candidate(prefix, total, { ...partial, ...changes });
  assert.equal(resume({ tag: '"edition-2"' }), null);
  assert.equal(resume({ range: `bytes 299-${total - 1}/${total}` }), null);
  assert.equal(resume({ body: partial.body.subarray(1) }), null);
  assert.deepEqual(
    candidate(prefix, total, { status: 200, body: bytes }),
    bytes
  );

  const saved = join(home, 'saved.v5');
  writeFileSync(saved, resume());
  const report = receipt('verify', recorded, '--pack', saved);
  assert.equal(report.ok, true);
  console.log(report);
  console.log(receipt('cite', recorded, '--pack', saved));

  const end = {
    status: 416,
    range: `bytes */${total}`,
    body: Buffer.from('error page'),
  };
  assert.equal(candidate(prefix, total, end), null);
  assert.deepEqual(candidate(bytes, total, end), bytes);
  // An error page was correctly ignored, but the saved prefix has one bad byte.
  const damaged = readFileSync(saved);
  damaged[100] ^= 1;
  writeFileSync(saved, candidate(damaged, total, end));
  assert.throws(
    () => receipt('verify', recorded, '--pack', saved),
    /Receipt bundle pack byte digest mismatch/
  );
}

try {
  const pin = build();
  replay();
  const id = await search(pin);
  const bundle = join(out, 'fresh.receipt.json');
  receipt(
    'export',
    id,
    '--config',
    join(home, 'mcp.json'),
    '--redact',
    '--out',
    bundle
  );
  const verified = receipt('verify', bundle, '--pack', pack);
  assert.equal(verified.redactedCaller, true);
  assert.equal(verified.decision, 'allow');
  assert.equal(
    receipt('cite', bundle, '--pack', pack).pack.stateRoot,
    pin.stateRoot
  );
  console.log('Resume checks, recorded replay and fresh MCP receipt passed.');
} finally {
  rmSync(home, { recursive: true, force: true });
}
