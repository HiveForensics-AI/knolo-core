import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const box = path.join(root, 'packages/box/bin/knolo-box.mjs');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
const mcp = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
if (process.argv.length > 3)
  throw new Error('Usage: node smoke.mjs [new-output-directory]');
const output = process.argv[2] ? path.resolve(process.argv[2]) : null;
const tmp = mkdtempSync(path.join(tmpdir(), 'knolo-invoice-reconciliation-'));

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function run(binary, args, home, allowedToFail = false) {
  const result = spawnSync(process.execPath, [binary, ...args], {
    cwd: home,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.ifError(result.error);
  if (!allowedToFail) assert.equal(result.status, 0, result.stderr);
  return result;
}

function build(home) {
  const config = path.join(home, 'box.json');
  mkdirSync(path.join(home, 'managed'));
  run(
    box,
    [
      'init',
      '--config',
      config,
      '--skills',
      path.join(here, 'skills'),
      '--managed-skills',
      path.join(home, 'managed'),
      '--agent',
      'publisher',
    ],
    home
  );
  run(box, ['build', '--config', config], home);
  const out = path.join(home, 'share');
  run(
    box,
    ['export', '--config', config, '--out', out, '--license', 'Apache-2.0'],
    home
  );
  const pin = readJson(path.join(home, '.knolo/box/pins.json')).scopes.skills;
  const policy = path.join(home, '.knolo/box/policy.json');
  const image = path.join(out, 'skills.v5');
  const digest = createHash('sha256').update(readFileSync(image)).digest('hex');
  assert.equal(digest, pin.sha256);
  return { image, policy, pin };
}

const probes = [
  ['statement row replay', /EUR 50\.00 total/, 'replay'],
  ['split payment', /EUR 5\.00 remains open/, 'split'],
  ['amount collision', /Leave R-81 unallocated/, 'collision'],
];

const client = new Client({
  name: 'invoice-reconciliation-demo',
  version: '1.0.0',
});
try {
  const { image, policy, pin } = build(tmp);
  const repeat = mkdtempSync(path.join(tmp, 'rebuild-'));
  const rebuilt = build(repeat);
  assert.equal(
    rebuilt.pin.sha256,
    pin.sha256,
    'independent rebuild byte digest'
  );
  assert.equal(
    rebuilt.pin.stateRoot,
    pin.stateRoot,
    'independent rebuild state root'
  );

  const reader = mkdtempSync(path.join(tmp, 'reader-'));
  const config = path.join(reader, 'knolo-mcp.json');
  run(
    cli,
    [
      'mount',
      'add',
      'sha256:' + pin.sha256,
      '--path',
      image,
      '--policy',
      policy,
      '--config',
      config,
      '--id',
      'skills',
      '--agent',
      'recon-reader',
      '--audit-dir',
      path.join(reader, 'audit'),
    ],
    reader
  );

  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [mcp, '--config', config],
      cwd: reader,
      env: { HOME: reader, USERPROFILE: reader },
    })
  );

  const artifacts = new Map([
    ['skills.v5', readFileSync(image)],
    ['policy.json', readFileSync(policy)],
  ]);
  for (const [query, expected, name] of probes) {
    const response = await client.callTool(
      {
        name: 'knolo_search',
        arguments: { query, limit: 5 },
      },
      undefined,
      { timeout: 10000 }
    );
    assert.ok(!response.isError, JSON.stringify(response));
    const payload =
      response.structuredContent ??
      JSON.parse(response.content.find(({ type }) => type === 'text').text);
    const hit = payload.hits.find((item) =>
      expected.test(JSON.stringify(item))
    );
    assert.ok(hit, JSON.stringify(payload.hits));
    const receiptId = hit.receiptId ?? payload.receipts?.[0]?.receiptId;
    assert.match(receiptId, /^qr_[a-z0-9]+$/);
    const bundle = path.join(reader, name + '.receipt.json');
    const pack = ['--pack', image];
    run(
      cli,
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        bundle,
      ],
      reader
    );
    const verify = JSON.parse(
      run(cli, ['receipt', 'verify', bundle, ...pack], reader).stdout
    );
    assert.equal(verify.ok, true);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.redactedCaller, true);

    const cite = JSON.parse(
      run(cli, ['receipt', 'cite', bundle, ...pack], reader).stdout
    );
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.pack.byteSha256, pin.sha256);
    assert.equal(cite.pack.stateRoot, pin.stateRoot);

    const invalid = readJson(bundle);
    invalid.receipt.queryResult.plan.textQuery.terms[0].text = 'unrelated-term';
    const badBundle = path.join(reader, name + '.tampered.json');
    writeFileSync(badBundle, JSON.stringify(invalid), 'utf8');
    assert.notEqual(
      run(cli, ['receipt', 'verify', badBundle, ...pack], reader, true).status,
      0
    );
    artifacts.set(name + '.receipt.json', readFileSync(bundle));
    artifacts.set(
      name + '.verify.json',
      JSON.stringify(verify, null, 2) + '\n'
    );
    artifacts.set(name + '.cite.json', JSON.stringify(cite, null, 2) + '\n');
    console.log(JSON.stringify({ case: name, verify, cite }));
  }
  const portablePin = {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
    license: 'Apache-2.0',
  };
  console.log(JSON.stringify({ pack: portablePin }));
  if (output) {
    mkdirSync(output); // Refuse to overwrite any existing directory.
    artifacts.set('pin.json', JSON.stringify(portablePin, null, 2) + '\n');
    for (const [name, contents] of artifacts) {
      writeFileSync(path.join(output, name), contents, { flag: 'wx' });
    }
  }
} finally {
  await client.close();
  rmSync(tmp, { recursive: true, force: true });
}
