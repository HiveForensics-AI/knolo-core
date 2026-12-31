import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditDesign, exampleManifest } from './audit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(here, 'verification');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sha = (file) =>
  createHash('sha256').update(readFileSync(file)).digest('hex');
function run(args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(
    result.status,
    0,
    result.stdout + result.stderr + (result.error ?? '')
  );
  return result.stdout;
}
const report = json(path.join(dir, 'report.json'));
assert.deepEqual(report.syntheticStudyAudit, auditDesign(exampleManifest()));
assert.deepEqual(
  report.verified.map((p) => p.alias),
  ['ms-qc', 'validation', 'decision']
);
const composition = path.join(dir, 'composition');
assert.match(run(['compose', 'verify', composition]), /VERIFIED/);
assert.match(
  run([
    'attest',
    'verify',
    path.join(composition, 'attestation.json'),
    '--composition',
    composition,
  ]),
  /VERIFIED/
);
const record = json(path.join(composition, 'composition.json'));
assert.equal(record.compositionRoot, report.compositionRoot);
for (const p of report.verified) {
  const image = path.join(dir, p.alias + '.v5');
  const bundle = path.join(dir, p.alias + '.receipt.json');
  assert.equal(sha(image), p.sha256);
  const inspected = JSON.parse(run(['inspect', image]));
  assert.equal(inspected.stateRoot, p.stateRoot);
  assert.equal(
    p.alias === 'decision'
      ? record.host.stateRoot
      : record.members.find((m) => m.alias === p.alias).stateRoot,
    p.stateRoot
  );
  assert.equal('sha256-' + sha(bundle), p.bundleSha256);
  assert.deepEqual(
    JSON.parse(run(['receipt', 'verify', bundle, '--pack', image])),
    json(path.join(dir, p.alias + '.verify.json'))
  );
  assert.deepEqual(
    JSON.parse(run(['receipt', 'cite', bundle, '--pack', image])),
    json(path.join(dir, p.alias + '.citation.json'))
  );
}
console.log(
  'VERIFIED: composition, cited attestation, 3 image pins, 3 portable query receipts and citations'
);
