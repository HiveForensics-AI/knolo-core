import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(repoRoot, 'scripts/check-reflex-dataset.mjs');

function makeEnvelope(count = 500, kind = 'synthetic-test') {
  return {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind,
    taskType: 'intent-classification',
    source: { name: 'fixture-ds' },
    tasks: Array.from({ length: count }, (_, idx) => ({
      id: `t-${idx + 1}`,
      family: `fam-${idx % 5}`,
      query: `query ${idx + 1}`,
      expectedIntent: `fam-${idx % 5}`,
    })),
  };
}

function runScript(args) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('check-reflex-dataset rejects extra args, unknown flags, and non-object/non-array JSON', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-ds-check-'));
  try {
    const validPath = path.join(dir, 'valid.json');
    writeFileSync(
      validPath,
      JSON.stringify(makeEnvelope(500, 'synthetic-test')),
      'utf8'
    );
    const parsedOut = JSON.parse(runScript([validPath]));
    assert.equal(parsedOut.status, 'synthetic-test-only');
    assert.equal(parsedOut.tasks, 500);

    // Extra positional argument must be rejected
    assert.throws(
      () => runScript([validPath, 'extra-arg']),
      /Usage: node scripts\/check-reflex-dataset\.mjs <tasks\.json>/
    );

    // Unknown flag must fail with usage error rather than file-not-found
    assert.throws(
      () => runScript(['--unknown']),
      /Usage: node scripts\/check-reflex-dataset\.mjs <tasks\.json>/
    );

    // Primitive / null JSON root must fail with clear root validation error
    const nullPath = path.join(dir, 'null.json');
    writeFileSync(nullPath, 'null', 'utf8');
    assert.throws(
      () => runScript([nullPath]),
      /Benchmark dataset file must contain a JSON array or dataset envelope object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkReflexDatasetInput rejects custom-prototype, exotic-brand, and revoked-Proxy inputs while accepting plain arrays and null-prototype envelopes', async () => {
  const { checkReflexDatasetInput } =
    await import('../../../scripts/check-reflex-dataset.mjs');
  const envelope = makeEnvelope(500, 'synthetic-test');
  const arrayRes = checkReflexDatasetInput(envelope.tasks);
  assert.equal(arrayRes.datasetKind, null);
  assert.equal(arrayRes.status, 'unclassified-only');

  const nullProtoEnvelope = Object.assign(Object.create(null), envelope);
  const envRes = checkReflexDatasetInput(nullProtoEnvelope);
  assert.equal(envRes.datasetKind, 'synthetic-test');
  assert.equal(envRes.status, 'synthetic-test-only');

  const customProtoEnvelope = Object.assign(
    Object.create({ kind: 'production' }),
    envelope
  );
  delete customProtoEnvelope.kind;
  assert.throws(
    () => checkReflexDatasetInput(customProtoEnvelope),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );

  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  assert.throws(
    () => checkReflexDatasetInput(strippedWeakRef),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );

  const strippedRegistry = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedRegistry, Object.prototype);
  assert.throws(
    () => checkReflexDatasetInput(strippedRegistry),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => checkReflexDatasetInput(revoked.proxy),
    /Benchmark dataset file must contain a JSON array or dataset envelope object/
  );
});
