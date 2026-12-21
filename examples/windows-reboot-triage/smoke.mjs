import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { topicsFor } from './triage.mjs';

const example = fileURLToPath(new URL('.', import.meta.url));
const packages = fileURLToPath(new URL('../../packages/', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'knolo reboot '));
const env = { HOME: home, USERPROFILE: home };
const boxConfig = join(home, 'box.json');
const out = join(home, 'export');
const image = join(out, 'skills.v5');
const config = join(home, 'reader.json');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

function run(pkg, ...args) {
  const bin = pkg === 'box' ? 'knolo-box.mjs' : 'knolo.mjs';
  return execFileSync(
    process.execPath,
    [join(packages, pkg, 'bin', bin), ...args],
    {
      cwd: home,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
}

function build() {
  mkdirSync(join(home, 'managed'));
  mkdirSync(out);
  run(
    'box',
    'init',
    '--config',
    boxConfig,
    '--skills',
    join(example, 'skills'),
    '--managed-skills',
    join(home, 'managed'),
    '--agent',
    'publisher'
  );
  run('box', 'build', '--config', boxConfig);
  run(
    'box',
    'export',
    '--config',
    boxConfig,
    '--out',
    out,
    '--license',
    'Apache-2.0'
  );
  const built = read(boxConfig).output;
  const { sha256, stateRoot } = read(join(built, 'pins.json')).scopes.skills;
  assert.equal(
    createHash('sha256').update(readFileSync(image)).digest('hex'),
    sha256
  );
  const sample = read(join(example, 'sample.receipt.json'));
  assert.deepEqual({ byteSha256: sha256, stateRoot }, sample.pack);
  console.log({ sha256, stateRoot });
  writeFileSync(
    config,
    JSON.stringify({
      agentId: 'reader',
      auditDir: join(home, 'audit'),
      mounts: [
        {
          id: 'skills',
          path: image,
          sha256,
          stateRoot,
          policyPath: join(built, 'policy.json'),
          agents: ['reader'],
          principal: 'box:reader',
        },
      ],
    })
  );
  return { byteSha256: sha256, stateRoot };
}

// Vary one field, preserve the original uncertainty and test a provider collision.
const power = {
  channel: 'System',
  provider: 'Microsoft-Windows-Kernel-Power',
  id: 41,
  bugcheckCode: 0,
};
const prior = {
  channel: 'System',
  provider: 'EventLog',
  id: 6008,
  message: 'LOCAL_ONLY',
};
const request = { channel: 'System', provider: 'User32', id: 1074 };
const report = {
  channel: 'System',
  provider: 'Microsoft-Windows-WER-SystemErrorReporting',
  id: 1001,
};
const cases = [
  [[power, prior], ['unclean restart']],
  [
    [{ ...power, bugcheckCode: 159 }, prior],
    ['decimal BugcheckCode', 'unclean restart'],
  ],
  [[report], ['decimal BugcheckCode']],
  [[{ ...power, bugcheckCode: '159' }, prior], ['unclean restart']],
  [[{ ...power, bugcheckCode: 0x100000000 }], ['unclean restart']],
  [
    [request, power, prior],
    ['shutdown intent', 'unclean restart'],
  ],
  [
    [
      { ...report, channel: 'Application' },
      { ...report, provider: 'Other' },
    ],
    ['numeric event'],
  ],
];

const sources = new Map([
  ['unclean restart', 'restart-correlation'],
  ['decimal BugcheckCode', 'stop-code'],
  ['shutdown intent', 'request-history'],
  ['numeric event', 'provider-scope'],
]);

async function query(client, topic) {
  const result = await client.callTool({
    name: 'knolo_search',
    arguments: { query: topic, limit: 1 },
  });
  assert.ok(!result.isError, JSON.stringify(result.content));
  const payload =
    result.structuredContent ?? JSON.parse(result.content[0].text);
  const hit = payload.hits[0];
  const name = sources.get(topic);
  assert.ok(
    hit?.excerpt.includes('source: skills/' + name + '/SKILL.md'),
    topic
  );
  assert.ok(
    hit.excerpt.includes('# ' + name),
    'expected guidance beyond the file header'
  );
  console.log(topic, '->', name);
  const id = payload.receipts?.[0]?.receiptId ?? hit.receiptId;
  assert.match(id, /^qr_/);
  return id;
}

const client = new Client({ name: 'restart-triage', version: '1.0.0' });
try {
  const pin = build();
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(packages, 'mcp/bin/knolo-mcp.mjs'), '--config', config],
      cwd: home,
      env,
    })
  );
  const seen = new Map();
  for (const [records, expected] of cases) {
    const topics = topicsFor(records);
    assert.deepEqual(topics, expected);
    for (const topic of topics) {
      if (!seen.has(topic)) seen.set(topic, await query(client, topic));
    }
  }
  const bundle = join(home, 'example.json');
  run(
    'cli',
    'receipt',
    'export',
    seen.get('unclean restart'),
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const json = read(bundle);
  assert.equal(seen.size, sources.size);
  assert.deepEqual(json.pack, pin);
  assert.equal(json.redacted.caller, true);
  assert.equal(json.receipt.query, 'unclean restart');
  assert.ok(!JSON.stringify(json).includes('LOCAL_ONLY'));
  verifyAndCite(bundle, pin);
  verifyAndCite(join(example, 'sample.receipt.json'), pin);
  const changed = join(home, 'changed.v5');
  const bytes = readFileSync(image);
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(changed, bytes);
  assert.throws(
    () => run('cli', 'receipt', 'verify', bundle, '--pack', changed),
    /digest mismatch/i
  );
  console.log('Rejected one-byte mutation.');
} finally {
  await client.close();
  rmSync(home, { recursive: true, force: true });
}

function verifyAndCite(bundle, pin) {
  const verified = JSON.parse(
    run('cli', 'receipt', 'verify', bundle, '--pack', image)
  );
  console.log(JSON.stringify(verified));
  assert.equal(verified.ok, true);
  assert.equal(verified.integrity, 'record-and-replay');
  const citation = JSON.parse(
    run('cli', 'receipt', 'cite', bundle, '--pack', image)
  );
  console.log(JSON.stringify(citation));
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.redactedCaller, true);
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.deepEqual(citation.pack, pin);
}
