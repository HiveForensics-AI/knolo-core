// Check the committed PostgreSQL Zero-Downtime Migrations pack end to end:
// 1. `knolo skill check` passes for every skill;
// 2. verification/skills.v5 matches pins.json and passes the publish check;
// 3. `knolo receipt verify` and `knolo receipt cite` accept the full and the
//    redacted receipt bundles and reproduce the committed reports;
// 4. every tampered copy is rejected;
// 5. a clean rebuild into a temporary directory reproduces every committed
//    verification file byte for byte.
// Usage: node examples/postgres-zero-downtime-migrations-pack/verify.mjs
// KNOLO_REPO_ROOT overrides the knolo-core checkout (default: ../..).
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ARTIFACTS,
  LICENSE,
  assertRepo,
  buildAll,
  knolo,
  loadCore,
  readJson,
  sha256Hex,
  skillsDir,
  tamperCases,
  verificationDir,
} from './pack-lib.mjs';

// Words that each skill's knowledge/ runbook must answer.
const SKILL_QUERIES = {
  'concurrent-indexes-and-constraints': 'INVALID index',
  'expand-contract-and-batched-backfills': 'keyset pagination',
  'lock-levels-and-queue-amplification': 'lock timeout backoff',
  'partitioning-and-fk-lock-hazards': 'DETACH FINALIZE',
  'safe-column-and-type-changes': 'volatile default',
};

assertRepo();
const core = await loadCore();
const file = (name) => path.join(verificationDir, name);
const imagePath = file('skills.v5');

// 1. Skill checks.
const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
assert.deepEqual(skills, Object.keys(SKILL_QUERIES).sort(), 'skill list');
const skillChecks = skills.map((name) => {
  const result = knolo(
    [
      'skill',
      'check',
      path.join(skillsDir, name),
      '--query',
      SKILL_QUERIES[name],
      '--json',
    ],
    { quiet: true }
  );
  assert.equal(result.status, 0, `skill check ${name}: ${result.stderr}`);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true, `skill check ${name}`);
  assert.ok(report.hits > 0, `skill check ${name} hits`);
  return { name, receiptId: report.receiptId, hits: report.hits };
});

// 2. Pin and publish check.
const bytes = readFileSync(imagePath);
const pin = readJson(file('pins.json')).scopes.skills;
assert.equal(sha256Hex(bytes), pin.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pin.stateRoot, 'skills.v5 stateRoot pin');
const publish = core.checkKnowledgePublishV5(bytes, { license: LICENSE });
assert.equal(publish.ok, true, 'publish check');
assert.deepEqual(publish.findings, [], 'publish findings');
const exportReport = readJson(file('export-report.json'));
assert.equal(exportReport.ok, true, 'export report ok');
assert.equal(exportReport.license, LICENSE, 'export report license');
assert.deepEqual(exportReport.findings, [], 'export report findings');
assert.equal(exportReport.images[0].sha256, pin.sha256, 'export report pin');
assert.equal(exportReport.images[0].stateRoot, pin.stateRoot);

// 3. Receipt verify and cite against the committed image.
function cli(args) {
  const result = knolo(args, { quiet: true });
  assert.equal(result.status, 0, `knolo ${args.join(' ')}: ${result.stderr}`);
  return JSON.parse(result.stdout);
}
const receipts = {};
for (const [bundle, verifyName, citeName, redacted] of [
  ['search.receipt.json', 'search.verify.json', 'search.cite.json', false],
  [
    'redacted.receipt.json',
    'redacted.verify.json',
    'verified-answer.json',
    true,
  ],
]) {
  const verified = cli([
    'receipt',
    'verify',
    file(bundle),
    '--pack',
    imagePath,
  ]);
  assert.equal(verified.ok, true, `${bundle} verify`);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.redactedCaller, redacted, `${bundle} redaction`);
  assert.equal(verified.byteSha256, pin.sha256);
  assert.equal(verified.stateRoot, pin.stateRoot);
  assert.deepEqual(verified, readJson(file(verifyName)), verifyName);

  const cited = cli(['receipt', 'cite', file(bundle), '--pack', imagePath]);
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.equal(
    cited.bundleSha256,
    `sha256-${sha256Hex(readFileSync(file(bundle)))}`
  );
  assert.deepEqual(cited, readJson(file(citeName)), citeName);
  receipts[bundle] = { receiptId: verified.receiptId, ok: verified.ok };
}
const redactedBundle = readJson(file('redacted.receipt.json'));
assert.equal(redactedBundle.receipt.caller, undefined, 'caller redacted');
assert.deepEqual(redactedBundle.redacted, { caller: true });

// 4. Tampered copies are rejected with the recorded errors.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-pg-verify-'));
let rebuilt;
try {
  const cases = tamperCases({
    full: file('search.receipt.json'),
    redacted: file('redacted.receipt.json'),
    imagePath,
    tmp,
  });
  assert.deepEqual(
    { ok: false, cases },
    readJson(file('search.verify-tampered.json')),
    'tamper cases'
  );

  // 5. Determinism: rebuild everything and compare byte for byte.
  const outDir = path.join(tmp, 'rebuild');
  rebuilt = await buildAll({ outDir, quiet: true });
  for (const name of ARTIFACTS) {
    const fresh = readFileSync(path.join(outDir, name));
    const committed = readFileSync(file(name));
    assert.ok(fresh.equals(committed), `rebuilt ${name} differs`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        skillChecks,
        receipts,
        tamperedRejected: cases.map((entry) => `${entry.name}: ${entry.error}`),
        rebuiltIdentical: ARTIFACTS,
        rebuiltStateRoot: rebuilt.pin.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
