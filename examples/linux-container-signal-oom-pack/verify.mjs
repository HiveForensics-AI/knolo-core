// node examples/linux-container-signal-oom-pack/verify.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  artifacts,
  build,
  bundles,
  core,
  digest,
  json,
  knolo,
  license,
  query,
  rejectChanges,
  replay,
  searches,
  skills,
  verification,
} from './pack-lib.mjs';

const file = (name) => join(verification, name);
assert.deepEqual(readdirSync(verification).sort(), artifacts);
const bytes = readFileSync(file('skills.v5'));
const pin = json(file('pins.json')).scopes.skills;
assert.equal(digest(bytes), pin.sha256, 'image SHA-256');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pin.stateRoot, 'image state root');
assert.equal(
  core.knowledgePolicyRootV5(json(file('policy.json'))),
  image.commit.policyRoot
);
const publish = core.checkKnowledgePublishV5(bytes, { license });
assert.equal(publish.ok, true);
assert.deepEqual(publish.findings, []);
const report = json(file('export-report.json'));
assert.equal(report.ok, true);
assert.equal(report.license, license);
assert.deepEqual(report.findings, []);
assert.deepEqual(report.images, [
  {
    scope: 'skills',
    sha256: pin.sha256,
    stateRoot: pin.stateRoot,
    bytes: bytes.length,
    chunks: publish.chunks,
    path: 'verification/skills.v5',
  },
]);

// Check the standalone skill and locate a runbook hit in the shared image.
// A hit in SKILL.md alone would miss a dropped knowledge.v5 sidecar.
assert.deepEqual(readdirSync(skills).sort(), Object.keys(searches).sort());
for (const [name, term] of Object.entries(searches)) {
  const check = knolo([
    'skill',
    'check',
    join(skills, name),
    '--query',
    term,
    '--json',
  ]);
  assert.equal(check.ok, true);
  assert.equal(check.name, name);
  assert.ok(check.hits > 0, name);
  const result = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH ${JSON.stringify(term)} LIMIT 50`
  );
  const ids = new Set(result.hits.map((hit) => hit.objectId));
  assert.ok(
    image.objects.some(
      (obj) =>
        ids.has(obj.id) && obj.meta.path === `skills/${name}/knowledge.v5`
    ),
    `Missing runbook hit for ${name}`
  );
  console.log('PASS skill and indexed runbook: ' + name);
}

const full = json(file('search.receipt.json')).receipt;
assert.equal(full.query, query);
assert.ok(full.caller?.agentId && full.recordDigest);
for (const bundle of bundles) {
  const data = json(file(bundle.name));
  if (bundle.redact) {
    assert.deepEqual(data.redacted, { caller: true });
    assert.equal(data.receipt.caller, undefined);
    assert.equal(data.receipt.recordDigest, undefined);
    assert.equal(data.receipt.query, query);
  }
  const { verified, cited } = replay(verification, bundle);
  assert.equal(verified.receiptId, full.receiptId);
  assert.equal(verified.byteSha256, pin.sha256);
  assert.equal(verified.stateRoot, pin.stateRoot);
  assert.equal(verified.decision, 'allow');
  assert.deepEqual(cited.pack, {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
  });
  assert.deepEqual(verified, json(file(bundle.verify)));
  assert.deepEqual(cited, json(file(bundle.cite)));
  console.log(
    'PASS verify and cite: ' + bundle.name + ' ' + verified.receiptId
  );
}

const tmp = mkdtempSync(join(tmpdir(), 'knolo-linux-check-'));
try {
  const rejected = rejectChanges(verification, tmp);
  assert.deepEqual(rejected, json(file('search.verify-tampered.json')));
  console.log('PASS rejected: ' + rejected.cases.map((c) => c.name).join(', '));
  const fresh = join(tmp, 'clean');
  await build(fresh);
  for (const name of artifacts) {
    assert.ok(
      readFileSync(file(name)).equals(readFileSync(join(fresh, name))),
      'Rebuild differs: ' + name
    );
  }
  console.log(
    `PASS ${license} publish check, ${publish.chunks} chunks, ${artifacts.length} byte-identical files`
  );
  console.log('sha256 ' + pin.sha256);
  console.log('stateRoot ' + pin.stateRoot);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
