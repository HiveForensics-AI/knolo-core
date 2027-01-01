import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { traceLot } from './trace.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pinDirectory = path.join(here, 'verification');

function run(script, directory) {
  const result = spawnSync(
    process.execPath,
    [path.join(here, script), directory],
    {
      encoding: 'utf8',
      timeout: 90_000,
    }
  );
  assert.ifError(result.error);
  return result;
}

function pass(script, directory) {
  const result = run(script, directory);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

test('committed portable artifacts replay without the MCP producer', () => {
  const received = JSON.parse(pass('review.mjs', pinDirectory));
  return readFile(path.join(pinDirectory, 'review.json'), 'utf8').then(
    (expected) => {
      assert.deepEqual(received, JSON.parse(expected));
    }
  );
});

test('published CLI 6.2.11 receipt proves the same query as the newer staging receipt', async () => {
  const bundle = path.join(pinDirectory, 'LOTNOVA17.cli-6.2.11.receipt.json');
  const image = path.join(pinDirectory, 'skills.v5');
  const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
  function runReceipt(command) {
    const result = spawnSync(
      process.execPath,
      [cli, 'receipt', command, bundle, '--pack', image],
      { encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  const saved = JSON.parse(
    await readFile(path.join(pinDirectory, 'cli-6.2.11.review.json'), 'utf8')
  );
  const verified = runReceipt('verify');
  // Staging additionally identifies the security level of older redactions.
  assert.equal(verified.verificationLevel, 'legacy-redacted');
  delete verified.verificationLevel;
  assert.deepEqual(verified, saved.verify);
  assert.deepEqual(runReceipt('cite'), saved.cite);
  const legacy = JSON.parse(await readFile(bundle, 'utf8')).receipt;
  const modern = JSON.parse(
    await readFile(path.join(pinDirectory, 'LOTNOVA17.receipt.json'), 'utf8')
  ).receipt;
  for (const key of ['queryResult', 'authorization', 'returned'])
    assert.deepEqual(legacy[key], modern[key]);
});

test('fresh publisher builds identical image and produces independently replayed joins', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-lot-smoke-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  pass('build.mjs', directory);
  assert.deepEqual(
    await readFile(path.join(directory, 'skills.v5')),
    await readFile(path.join(pinDirectory, 'skills.v5'))
  );
  const captured = JSON.parse(pass('capture.mjs', directory));
  const reviewed = JSON.parse(pass('review.mjs', directory));
  assert.deepEqual(reviewed.decisions, captured);
  assert.equal(Object.keys(reviewed.verification).length, 6);
});

test('receiver rejects edited evidence and a valid receipt substituted from another query', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-lot-negative-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await cp(pinDirectory, directory, { recursive: true });
  const target = path.join(directory, 'LOTNOVA17.receipt.json');
  const original = await readFile(target);
  const bundle = JSON.parse(original);
  bundle.receipt.queryResult.resultRoot = 'sha256-' + '0'.repeat(64);
  await writeFile(target, JSON.stringify(bundle));
  const tampered = run('review.mjs', directory);
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /receipt verify/i);

  const unrelated = await readFile(
    path.join(directory, 'LOTNOVA170.receipt.json')
  );
  await writeFile(target, unrelated);
  const substituted = run('review.mjs', directory);
  assert.equal(substituted.status, 1);
  assert.match(substituted.stderr, /LOTNOVA170.*LOTNOVA17/s);

  await writeFile(target, original);
  const pack = path.join(directory, 'skills.v5');
  const bytes = await readFile(pack);
  bytes[bytes.length - 1] ^= 1;
  await writeFile(pack, bytes);
  assert.equal(run('review.mjs', directory).status, 1);
});

test('join refuses duplicate assembly, duplicate shipment and over-dispatch instead of inventing totals', async () => {
  const record = 'Trace record: lot LOTX; assembly ASSEMBLYA; units 2.';
  const shipment =
    'Dispatch record: assembly ASSEMBLYA; shipment DISPATCHB; units 2.';
  await assert.rejects(
    traceLot('LOTX', async () => [record, record]),
    /Duplicate assembly/
  );
  await assert.rejects(
    traceLot('LOTX', async (query) =>
      query === 'LOTX' ? [record] : [shipment, shipment]
    ),
    /Duplicate shipment/
  );
  await assert.rejects(
    traceLot('LOTX', async (query) =>
      query === 'LOTX' ? [record] : [shipment.replace('units 2', 'units 3')]
    ),
    /Dispatch exceeds assembly count/
  );
});
