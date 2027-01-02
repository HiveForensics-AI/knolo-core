// Offline automated tests for the two-pack compose-and-attest demo (#308).
// Usage: node --test examples/compose-packs/two-pack-demo/demo.test.mjs

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  RECEIPT_INTEGRITY_DISCLAIMER,
  runTwoPackDemo,
  validatePositiveInt,
} from './demo.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const demoScript = path.join(here, 'demo.mjs');
const knoloBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;

test('composes two Apache-2.0 upstream images with a derived host without mutating state roots', async () => {
  const result = await runTwoPackDemo({ runTamperCheck: true });

  assert.equal(result.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.equal(result.packs.upstream.length, 2);

  const [refundPack, escalationPack] = result.packs.upstream;
  const derivedPack = result.packs.derivedHost;

  assert.equal(refundPack.format, 'v5-knowledge-image');
  assert.equal(escalationPack.format, 'v5-knowledge-image');
  assert.equal(derivedPack.format, 'v5-knowledge-image');

  assert.match(refundPack.stateRoot, STATE_ROOT_RE);
  assert.match(escalationPack.stateRoot, STATE_ROOT_RE);
  assert.match(derivedPack.stateRoot, STATE_ROOT_RE);
  assert.match(result.composition.compositionRoot, STATE_ROOT_RE);

  // All four roots must be distinct cryptographic digests.
  const distinctRoots = new Set([
    refundPack.stateRoot,
    escalationPack.stateRoot,
    derivedPack.stateRoot,
    result.composition.compositionRoot,
  ]);
  assert.equal(distinctRoots.size, 4);

  // Composition cites both upstream packs and keeps the derived pack as host.
  assert.equal(result.composition.verifyOutput, 'VERIFIED');
  assert.equal(result.composition.format, 'composition-record-1');
  assert.equal(result.composition.hostStateRoot, derivedPack.stateRoot);
  assert.equal(result.composition.members.length, 2);
  const byAlias = new Map(
    result.composition.members.map((member) => [member.alias, member])
  );
  assert.equal(byAlias.get('refund-policy')?.stateRoot, refundPack.stateRoot);
  assert.equal(
    byAlias.get('escalation-sla')?.stateRoot,
    escalationPack.stateRoot
  );

  // Composed query runs offline across both upstream packs.
  assert.equal(
    result.query.compositionRoot,
    result.composition.compositionRoot
  );
  const queriedByAlias = new Map(
    result.query.results.map((row) => [row.alias, row])
  );
  assert.equal(queriedByAlias.get('refund-policy')?.status, 'queried');
  assert.equal(queriedByAlias.get('escalation-sla')?.status, 'queried');
  assert.ok(queriedByAlias.get('refund-policy').hitCount >= 1);
  assert.ok(queriedByAlias.get('escalation-sla').hitCount >= 1);

  // Attestation records statement `cited` and verifies cleanly.
  assert.equal(result.attestation.statement, 'cited');
  assert.equal(result.attestation.verifyOutput, 'VERIFIED');
  assert.equal(
    result.attestation.compositionRoot,
    result.composition.compositionRoot
  );
  assert.equal(result.attestation.signed, false);

  // Neither upstream pack nor the derived pack changed bytes or stateRoot.
  for (const alias of ['refund-policy', 'escalation-sla', 'billing-handbook']) {
    assert.equal(result.immutability[alias].sha256Unchanged, true);
    assert.equal(result.immutability[alias].stateRootUnchanged, true);
  }

  // Tampered members and tampered attestation fail closed.
  assert.equal(result.tamperChecks['refund-policy'].failedClosed, true);
  assert.equal(result.tamperChecks['escalation-sla'].failedClosed, true);
  assert.equal(result.tamperChecks.attestation.failedClosed, true);
});

test('compositionRoot is deterministic and independent of members.json paths', async (t) => {
  const dirA = await mkdtemp(path.join(tmpdir(), 'knolo-two-pack-a-'));
  const dirB = await mkdtemp(path.join(tmpdir(), 'knolo-two-pack-b-'));
  t.after(async () => {
    await rm(dirA, { recursive: true, force: true });
    await rm(dirB, { recursive: true, force: true });
  });

  const runA = await runTwoPackDemo({
    outDir: dirA,
    runTamperCheck: false,
    keepWorkDir: true,
  });
  const runB = await runTwoPackDemo({
    outDir: dirB,
    runTamperCheck: false,
    keepWorkDir: true,
  });

  // Independent directories with different absolute paths in members.json
  // produce identical stateRoots and compositionRoot.
  assert.equal(
    runA.packs.upstream[0].stateRoot,
    runB.packs.upstream[0].stateRoot
  );
  assert.equal(
    runA.packs.upstream[1].stateRoot,
    runB.packs.upstream[1].stateRoot
  );
  assert.equal(
    runA.packs.derivedHost.stateRoot,
    runB.packs.derivedHost.stateRoot
  );
  assert.equal(
    runA.composition.compositionRoot,
    runB.composition.compositionRoot
  );

  // Confirm CLI refuses to overwrite an existing composition directory.
  const overwrite = spawnSync(
    process.execPath,
    [
      knoloBin,
      'compose',
      'create',
      '--members',
      path.join(dirA, 'members.json'),
      '--host',
      path.join(dirA, 'billing-handbook.v5'),
      '--out',
      path.join(dirA, 'composition'),
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(overwrite.status, 0);
  assert.match(overwrite.stderr, /Refusing to overwrite/);
});

test('validates queryLimit (including rejecting -0) and handles revoked Proxy options fail-closed', async () => {
  for (const invalid of [
    -0,
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '5',
    null,
  ]) {
    assert.throws(() => validatePositiveInt(invalid, 'queryLimit'), RangeError);
    await assert.rejects(
      () => runTwoPackDemo({ queryLimit: invalid }),
      RangeError
    );
  }

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(() => runTwoPackDemo(revoked), TypeError);

  await assert.rejects(() => runTwoPackDemo([]), TypeError);

  await assert.rejects(
    () => runTwoPackDemo({ queryTerm: 'refund" OR "' }),
    RangeError
  );
});

test('CLI runner produces valid JSON output with verified composition and disclaimer', async () => {
  const proc = spawnSync(process.execPath, [demoScript, '--json'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.disclaimer, RECEIPT_INTEGRITY_DISCLAIMER);
  assert.equal(parsed.composition.verifyOutput, 'VERIFIED');
  assert.equal(parsed.attestation.verifyOutput, 'VERIFIED');
  assert.equal(parsed.attestation.statement, 'cited');
  assert.equal(parsed.tamperChecks['refund-policy'].failedClosed, true);
  assert.equal(parsed.tamperChecks['escalation-sla'].failedClosed, true);
  assert.equal(parsed.tamperChecks.attestation.failedClosed, true);
});

test('README documents version pins, commands, and integrity disclaimer', async () => {
  const readme = await readFile(path.join(here, 'README.md'), 'utf8');
  assert.match(readme, /@knolo\/cli@6\.2\.14/);
  assert.match(readme, /@knolo\/box@0\.1\.4/);
  assert.match(readme, /@knolo\/core@6\.2\.8/);
  assert.match(readme, /COMPOSITION_DIGEST_MISMATCH/);
  assert.match(
    readme,
    /A receipt is an integrity check; it does not mean a claim is proven\./
  );
  assert.match(readme, /Apache-2\.0/);
});

test('rejects non-plain objects and inherited prototype options fail-closed', async () => {
  await assert.rejects(() => runTwoPackDemo(new Date()), TypeError);
  await assert.rejects(() => runTwoPackDemo(new Map()), TypeError);
  await assert.rejects(
    () => runTwoPackDemo(Object.create({ runTamperCheck: false })),
    TypeError
  );
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);
  await assert.rejects(() => runTwoPackDemo(strippedDate), TypeError);

  const nullProtoBadLimit = Object.create(null);
  nullProtoBadLimit.queryLimit = -0;
  await assert.rejects(() => runTwoPackDemo(nullProtoBadLimit), RangeError);
});
