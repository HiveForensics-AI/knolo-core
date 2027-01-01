// Build locally, read through a second agent and check a portable receipt.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { compare, reviewNotes } from './compare.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: { packages: { type: 'string' }, record: { type: 'string' } },
});
const packages = path.resolve(
  values.packages ?? path.join(here, '../../packages')
);
const bin = (pkg, name) => path.join(packages, pkg, 'bin', name + '.mjs');
const cli = bin('cli', 'knolo');
const box = bin('box', 'knolo-box');
const mcp = bin('mcp', 'knolo-mcp');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, obj) =>
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });
const sample = read(path.join(here, 'measurements.json'));
const root = compare(sample).find(({ name }) => name === sample.entry);
const queryText = 'combined gzip savings';
const expected =
  'Combined gzip savings for ' +
  sample.entry +
  ' total ' +
  root.gzip.measured +
  ' bytes.';
const dir = mkdtempSync(path.join(tmpdir(), 'knolo-bundle-review-'));
const home = {
  HOME: dir,
  USERPROFILE: dir,
  PATH: process.env.PATH,
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
};
const at = (...parts) => path.join(dir, ...parts);
const run = (file, ...args) =>
  execFileSync(process.execPath, [file, ...args], {
    cwd: dir,
    env: home,
    encoding: 'utf8',
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function build() {
  for (const { name, markdown } of reviewNotes(sample)) {
    mkdirSync(at('skills', name), { recursive: true });
    writeFileSync(at('skills', name, 'SKILL.md'), markdown, { flag: 'wx' });
  }
  const boxConfig = at('box.json');
  mkdirSync(at('managed'));
  run(
    box,
    'init',
    '--config',
    boxConfig,
    '--skills',
    at('skills'),
    '--managed-skills',
    at('managed'),
    '--agent',
    'publisher'
  );
  run(box, 'build', '--config', boxConfig);
  const report = JSON.parse(
    run(
      box,
      'export',
      '--config',
      boxConfig,
      '--out',
      at('pack'),
      '--license',
      'Apache-2.0'
    )
  );
  assert.equal(report.ok, true);
  assert.deepEqual(
    report.images.map((i) => i.scope),
    ['skills']
  );
  const [{ sha256, stateRoot }] = report.images;
  const file = at('pack', 'skills.v5');
  assert.equal(
    createHash('sha256').update(readFileSync(file)).digest('hex'),
    sha256
  );
  assert.ok(JSON.parse(run(cli, 'verify', file)).verified);
  return { file, pin: { sha256, stateRoot } };
}

async function query({ file, pin }) {
  const config = at('reader.json');
  const principal = 'box:reader';
  const agentId = 'bundle-reviewer';
  write(at('policy.json'), {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  });
  write(config, {
    agentId,
    auditDir: at('audit'),
    mounts: [
      {
        id: 'skills',
        path: file,
        ...pin,
        principal,
        agents: [agentId],
        policyPath: at('policy.json'),
      },
    ],
  });
  const client = new Client({ name: 'bundle-size-review', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [mcp, '--config', config],
    cwd: dir,
    env: home,
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query: queryText, limit: 1 },
    });
    assert.notEqual(result.isError, true);
    const data = result.structuredContent ?? JSON.parse(result.content[0].text);
    const [hit] = data.hits;
    assert.ok(
      hit?.excerpt.includes(expected),
      'missing measured change in top hit'
    );
    const receipt = hit.receiptId ?? data.receipts[0].receiptId;
    assert.match(receipt, /^qr_/);
    run(
      cli,
      'receipt',
      'export',
      receipt,
      '--config',
      config,
      '--redact',
      '--out',
      at('search.receipt.json')
    );
    return receipt;
  } finally {
    await client.close();
  }
}

function replay(bundle, { file, pin }) {
  const { receipt } = read(bundle);
  assert.equal(receipt.query, queryText);
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.returned.length, 1);
  assert.equal(
    receipt.returned[0].objectId,
    receipt.queryResult.hits[0].objectId
  );
  const committed = Object.hasOwn(receipt, 'callerCommitment');
  const args = [bundle, '--pack', file];
  if (committed) args.push('--strict');
  const checked = JSON.parse(run(cli, 'receipt', 'verify', ...args));
  if (committed) assert.equal(checked.verificationLevel, 'record-digest');
  assert.equal(checked.ok, true);
  assert.equal(checked.redactedCaller, true);
  assert.equal(checked.integrity, 'record-and-replay');
  assert.equal(checked.decision, 'allow');
  assert.equal(checked.byteSha256, pin.sha256);
  assert.equal(checked.stateRoot, pin.stateRoot);
  const cite = JSON.parse(run(cli, 'receipt', 'cite', ...args));
  assert.equal(cite.version, 'knolo-verified-answer-v1');
  assert.equal(cite.pack.byteSha256, pin.sha256);
  assert.equal(cite.pack.stateRoot, pin.stateRoot);
  return { checked, cite, returned: receipt.returned };
}

try {
  const pack = build();
  const id = await query(pack);
  const fresh = replay(at('search.receipt.json'), pack);
  assert.equal(fresh.checked.receiptId, id);
  const reportsLevel = Object.hasOwn(fresh.checked, 'verificationLevel');
  if (reportsLevel) {
    assert.equal(fresh.checked.verificationLevel, 'record-digest');
  }
  if (values.record) {
    const output = path.resolve(values.record);
    mkdirSync(output);
    copyFileSync(pack.file, path.join(output, 'skills.v5'));
    copyFileSync(
      at('search.receipt.json'),
      path.join(output, 'search.receipt.json')
    );
    write(path.join(output, 'verify.json'), fresh.checked);
    write(path.join(output, 'cite.json'), fresh.cite);
  } else {
    const saved = (filename) => path.join(here, 'verification', filename);
    assert.deepEqual(readFileSync(saved('skills.v5')), readFileSync(pack.file));
    const previous = replay(saved('search.receipt.json'), pack);
    assert.deepEqual(previous.returned, fresh.returned);
    // The archived caller was redacted before caller commitments existed.
    const expectedCheck = read(saved('verify.json'));
    if (reportsLevel) expectedCheck.verificationLevel = 'legacy-redacted';
    assert.deepEqual(previous.checked, expectedCheck);
    assert.deepEqual(previous.cite, read(saved('cite.json')));
  }
  console.log(expected);
  console.log(JSON.stringify(fresh, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
