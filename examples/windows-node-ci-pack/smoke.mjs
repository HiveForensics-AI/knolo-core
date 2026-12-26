// From the repository root after building core, exchange and mcp.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const fixture = (name) => path.join(here, 'verification', name);
const saved = read(fixture('search.receipt.json'));
const glama = read(path.join(here, '../ci-receipt-verify/query.receipt.json'));
const agentId = 'pack-reader';
const skills = mount(saved, fixture('skills.v5'), fixture('policy.json'));
const other = mount(
  glama,
  path.join(here, '../glama/demo.v5'),
  path.join(here, '../glama/policy.json')
);

function mount(bundle, image, policyPath) {
  return {
    id: bundle.receipt.imageId,
    path: image,
    policyPath,
    sha256: bundle.pack.byteSha256,
    stateRoot: bundle.pack.stateRoot,
    agents: [agentId],
    principal: bundle.principal,
  };
}

function run(script, args, env = {}) {
  return JSON.parse(
    execFileSync(process.execPath, [script, ...args], {
      cwd: repo,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      stdio: 'pipe',
      timeout: 30000,
    })
  );
}

const cli = (...args) =>
  run('packages/cli/bin/knolo.mjs', ['receipt', ...args]);
const temp = mkdtempSync(path.join(tmpdir(), 'knolo windows ci '));
const config = path.join(temp, 'knolo-mcp.json');
const auditDir = path.join(temp, 'audit');

function search(mounts, query, maxExcerptBytes = 1600) {
  writeFileSync(
    config,
    JSON.stringify({ agentId, auditDir, mounts, maxExcerptBytes })
  );
  const result = run(
    'examples/windows-node-ci-pack/query.mjs',
    query ? [query] : [],
    {
      KNOLO_MCP_CONFIG: config,
    }
  );
  const out = path.join(temp, result.receiptId + '.json');
  cli('export', result.receiptId, '--config', config, '--redact', '--out', out);
  const { receipt, pack } = read(out);
  assert.deepEqual(
    pack,
    saved.pack,
    'the exported receipt must belong to the Windows pack'
  );
  assert.equal(receipt.query, query ?? 'PATHEXT shim');
  assert.equal(result.receiptId, receipt.receiptId);
  assert.equal(result.imageId, receipt.imageId);
  assert.equal(result.hitCount, receipt.returned.length);
  assert.equal(result.stateRoot, pack.stateRoot);
  assert.equal(result.paths.length, receipt.returned.length);
  assert.deepEqual(result.returned, receipt.returned);
  assert.equal(cli('verify', out, '--pack', skills.path).ok, true);
  assert.deepEqual(cli('cite', out, '--pack', skills.path).pack, saved.pack);
  return result;
}

try {
  assert.equal(saved.receipt.query, 'CRLF fixtures');
  const original = fixture('search.receipt.json');
  assert.deepEqual(
    cli('verify', original, '--pack', skills.path),
    read(fixture('search.verify.json'))
  );
  assert.deepEqual(
    cli('cite', original, '--pack', skills.path),
    read(fixture('verified-answer.json'))
  );

  // The first mount has no matching chunks, but still gets a receipt if searched.
  const full = search([other, skills], saved.receipt.query);
  assert.deepEqual(full.returned, saved.receipt.returned);
  const short = search(
    [other, { ...skills, id: 'windows-ci' }],
    saved.receipt.query,
    256
  );
  assert.equal(short.imageId, 'windows-ci');
  assert.deepEqual(
    short.returned,
    full.returned.map((row) => ({ ...row, end: Math.min(row.end, 256) }))
  );

  // Both packs match a term here. Only the Windows hits should be displayed.
  assert.ok(search([skills, other], 'Windows refunds').hitCount > 0);
  assert.equal(
    search([other, skills], 'annual enterprise refunds').hitCount,
    0
  );
  assert.ok(search([skills]).hitCount > 0);
  // A name alone is insufficient, and two aliases must not pick a winner.
  assert.throws(
    () => search([{ ...other, id: 'skills' }]),
    /Mount the pinned Windows CI image/
  );
  assert.throws(
    () =>
      search([
        { ...skills, id: 'first' },
        { ...skills, id: 'second' },
      ]),
    /Mount the pinned Windows CI image/
  );
  assert.equal(
    readdirSync(auditDir).filter((name) => name.startsWith('qr_')).length,
    5,
    'one receipt per query and none for a missing or ambiguous pin'
  );
  console.log(
    'Verified five Windows pack searches and rejected two invalid mount selections.'
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
