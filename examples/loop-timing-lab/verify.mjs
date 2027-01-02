// Check the Loop Timing Lab pack against the workspace Knolo packages.
// Usage: node examples/loop-timing-lab/verify.mjs
//
// Runs offline. It does not call a registry, a model, or a hosted service.
// Every generated file goes to an OS temporary directory that is removed at
// the end, so the checkout stays clean.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const { ask } = require('./scripts/ask.cjs');

const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const file = (...names) => path.join(here, ...names);
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

for (const name of ['core', 'knolo-tools', 'box', 'mcp']) {
  assert.ok(
    existsSync(path.join(repo, 'packages', name, 'dist')),
    `build packages/${name} first; see examples/loop-timing-lab/README.md`
  );
}

const pin = json(file('pin.json'));
const imagePath = file('skills.v5');
const policyPath = file('policy.json');
const image = readFileSync(imagePath);
const slugs = json(file('evidence/lookups.json')).map((row) => row.card);
const mcpVersion = json(path.join(repo, 'packages/mcp/package.json')).version;
assert.equal(slugs.length, 7);

// Keep a caller's KNOLO_* settings away from the tools under test.
const baseEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('KNOLO_'))
);
const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-loop-timing-'));
const options = (home) => ({
  cwd: home,
  env: { ...baseEnv, HOME: home, USERPROFILE: home },
  windowsHide: true,
});
function run(bin, args, home, expectFailure = false) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    ...options(home),
    encoding: 'utf8',
    timeout: 60000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (!expectFailure) {
    const label = `${path.basename(bin)} ${args.slice(0, 2).join(' ')}`;
    assert.equal(result.status, 0, `${label} failed\n${result.stderr}`);
  }
  return result;
}
const runJson = (bin, args, home) => JSON.parse(run(bin, args, home).stdout);

try {
  // 1. Calculator arithmetic, routing, fixtures and saved lookup table.
  const smoke = spawnSync(process.execPath, [file('scripts/smoke.cjs')], {
    cwd: here,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.equal(smoke.status, 0, smoke.stderr);
  process.stdout.write(smoke.stdout);

  // 2. Committed image and README carry the same pin.
  assert.equal(sha256(image), pin.byteSha256, 'skills.v5 SHA-256 pin');
  assert.match(pin.stateRoot, /^sha256-[a-f0-9]{64}$/);
  const readme = readFileSync(file('README.md'), 'utf8');
  assert.ok(readme.includes(pin.byteSha256), 'README states the SHA-256');
  assert.ok(readme.includes(pin.stateRoot), 'README states the state root');

  // 3. Rebuild the image from skills/ under a fresh publisher home.
  const publisher = path.join(tmp, 'publisher');
  const boxConfig = path.join(publisher, 'box.config.json');
  const skills = path.join(publisher, 'skills');
  const managed = path.join(publisher, 'managed-skills');
  mkdirSync(managed, { recursive: true });
  cpSync(file('skills'), skills, { recursive: true });
  run(
    boxBin,
    [
      'init',
      '--config',
      boxConfig,
      '--skills',
      skills,
      '--managed-skills',
      managed,
      '--agent',
      'publisher',
    ],
    publisher
  );
  run(boxBin, ['build', '--config', boxConfig], publisher);
  const built = path.join(publisher, '.knolo', 'box');
  assert.ok(
    readFileSync(path.join(built, 'skills.v5')).equals(image),
    'rebuilt image differs from skills.v5 (check for CRLF in skills/)'
  );
  assert.deepEqual(json(path.join(built, 'policy.json')), json(policyPath));
  const builtPin = json(path.join(built, 'pins.json')).scopes.skills;
  assert.equal(builtPin.sha256, pin.byteSha256);
  assert.equal(builtPin.stateRoot, pin.stateRoot);
  const exported = runJson(
    boxBin,
    [
      'export',
      '--config',
      boxConfig,
      '--out',
      path.join(publisher, 'export'),
      '--license',
      'Apache-2.0',
    ],
    publisher
  );
  assert.equal(exported.ok, true);
  assert.deepEqual(exported.findings, [], 'export secret scan findings');
  assert.equal(exported.images.length, 1);
  assert.equal(exported.images[0].sha256, pin.byteSha256);
  assert.equal(exported.images[0].stateRoot, pin.stateRoot);
  const chunks = exported.images[0].chunks;
  console.log(
    `PASS rebuilt image equals skills.v5 (${image.length} bytes, ${chunks} chunks); export reported no findings`
  );

  // 4. The CLI verifies the committed image.
  const receiver = path.join(tmp, 'receiver');
  mkdirSync(path.join(receiver, 'audit'), { recursive: true });
  const imageReport = runJson(cliBin, ['verify', imagePath], receiver);
  assert.deepEqual(imageReport, json(file('evidence/image.verify.json')));
  assert.equal(imageReport.stateRoot, pin.stateRoot);
  console.log('PASS knolo verify skills.v5 matches evidence/image.verify.json');

  // 5. Each saved receipt verifies and cites to the saved reports.
  for (const slug of slugs) {
    const bundle = file('receipts', `${slug}.receipt.json`);
    for (const action of ['verify', 'cite']) {
      const report = runJson(
        cliBin,
        ['receipt', action, bundle, '--pack', imagePath],
        receiver
      );
      const saved = json(file('receipts', `${slug}.${action}.json`));
      // A newer CLI may add fields to a report. Every saved field must match.
      for (const [field, value] of Object.entries(saved)) {
        assert.deepEqual(
          report[field],
          value,
          `${slug} receipt ${action}: ${field}`
        );
      }
    }
  }
  console.log('PASS knolo receipt verify and cite on 7 saved receipts');

  // 6. Mount a copy by SHA-256, look up each card over MCP stdio, then
  // export, verify and cite the fresh receipts.
  const pack = path.join(receiver, 'skills.v5');
  const policy = path.join(receiver, 'policy.json');
  const mcpConfig = path.join(receiver, 'knolo-mcp.json');
  copyFileSync(imagePath, pack);
  copyFileSync(policyPath, policy);
  run(
    cliBin,
    [
      'mount',
      'add',
      `sha256:${pin.byteSha256}`,
      '--path',
      pack,
      '--policy',
      policy,
      '--config',
      mcpConfig,
      '--id',
      'loop-timing',
      '--agent',
      'receiver',
      '--audit-dir',
      path.join(receiver, 'audit'),
    ],
    receiver
  );
  const mount = json(mcpConfig);
  assert.equal(mount.mounts.length, 1);
  assert.equal(mount.mounts[0].sha256, pin.byteSha256);
  assert.equal(mount.mounts[0].stateRoot, pin.stateRoot);
  // The phrase card has nine sections; the server default returns eight.
  mount.maxHits = 20;
  writeFileSync(mcpConfig, `${JSON.stringify(mount, null, 2)}\n`);
  const fresh = await ask(
    process.execPath,
    [mcpBin, '--config', mcpConfig],
    options(receiver),
    mcpVersion
  );
  assert.deepEqual(fresh.map((row) => row.slug).sort(), [...slugs].sort());
  const sections = fresh.reduce((sum, row) => sum + row.sections, 0);
  console.log(
    `PASS 7 MCP path lookups returned whole cards (${sections} sections); a missing path returned nothing`
  );
  for (const { slug, query, id, sections: hits } of fresh) {
    const out = path.join(receiver, `${slug}.receipt.json`);
    run(
      cliBin,
      ['receipt', 'export', id, '--config', mcpConfig, '--out', out],
      receiver
    );
    const bundle = json(out);
    assert.equal(bundle.receipt.query, query);
    assert.equal(bundle.receipt.hitCount, hits);
    assert.deepEqual(bundle.pack, pin);
    const verified = runJson(
      cliBin,
      ['receipt', 'verify', out, '--pack', pack],
      receiver
    );
    assert.equal(verified.ok, true);
    assert.equal(verified.receiptId, id);
    assert.equal(verified.integrity, 'record-and-replay');
    assert.equal(verified.decision, 'allow');
    assert.equal(verified.byteSha256, pin.byteSha256);
    assert.equal(verified.stateRoot, pin.stateRoot);
    const cited = runJson(
      cliBin,
      ['receipt', 'cite', out, '--pack', pack],
      receiver
    );
    assert.equal(cited.version, 'knolo-verified-answer-v1');
    assert.deepEqual(cited.pack, pin);
    assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
  }
  console.log('PASS knolo receipt export, verify and cite on 7 fresh receipts');

  // 7. A bundle that names a different image digest is rejected.
  const tampered = json(file('receipts', 'endpoint-cancellation.receipt.json'));
  tampered.pack.byteSha256 = '0'.repeat(64);
  const tamperedPath = path.join(receiver, 'tampered.receipt.json');
  writeFileSync(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`);
  const rejected = run(
    cliBin,
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    receiver,
    true
  );
  assert.notEqual(rejected.status, 0, 'tampered bundle must fail verify');
  assert.match(rejected.stderr, /receipt bundle pack byte digest mismatch/i);
  console.log('PASS a bundle with a changed image digest is rejected');

  console.log(
    JSON.stringify(
      {
        ok: true,
        byteSha256: pin.byteSha256,
        stateRoot: pin.stateRoot,
        imageBytes: image.length,
        chunks,
        rebuiltImageMatches: true,
        savedReceiptsVerifiedAndCited: slugs.length,
        freshReceiptsVerifiedAndCited: fresh.length,
        tamperedRejected: true,
        knoloMcp: mcpVersion,
        generatedArtifacts: 'temporary directory only',
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
