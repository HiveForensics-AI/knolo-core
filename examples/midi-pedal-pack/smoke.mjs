import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspectClip } from './diagnose.mjs';

const clip = JSON.parse(
  await readFile(new URL('./clip.json', import.meta.url), 'utf8')
);

test('one status byte changes which piano releases the note', () => {
  assert.deepEqual(inspectClip(clip), [
    { channel: 1, rule: 'deferred', notes: [60] },
  ]);
  const repaired = structuredClone(clip);
  repaired[3][1] = 176;
  assert.deepEqual(inspectClip(repaired), []);
});

test('same tick events keep wire order and CC64 switches between 63 and 64', () => {
  const on = [0, 144, 65, 1];
  const off = [12, 128, 65, 48];
  const down = [12, 176, 64, 64];
  assert.deepEqual(inspectClip([on, down, off]), [
    { channel: 1, rule: 'deferred', notes: [65] },
  ]);
  assert.deepEqual(inspectClip([on, off, down]), [
    { channel: 1, rule: 'carry', notes: [] },
  ]);
  assert.deepEqual(inspectClip([on, down, off, [13, 176, 64, 63]]), []);
});

test('a pedal lift spares keys still held on the same channel', () => {
  assert.deepEqual(
    inspectClip([
      [0, 159, 60, 72],
      [0, 159, 72, 90],
      [1, 191, 64, 127],
      [2, 143, 60, 0],
      [3, 191, 64, 0],
    ]),
    [{ channel: 16, rule: 'held', notes: [72] }]
  );
});

test('declines unmodelled controls, ambiguous voices and incomplete captures', () => {
  const on = [1, 144, 60, 42];
  for (const events of [
    [],
    [on, on],
    [[0, 128, 60, 0]],
    [[0, 176, 66, 127]],
    [[0, 144, 128, 32]],
    [on, [0, 128, 60, 0]],
    [...clip, [800, 144, 60, 10]],
  ]) {
    assert.throws(() => inspectClip(events), /clip|event/i);
  }
});

test('retrieve each remedy and replay the recorded receipt against a fresh build', async (t) => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'piano clip '));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const here = path.dirname(fileURLToPath(import.meta.url));
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd: here,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const events = path.join(tmp, 'events.json');
  await writeFile(
    events,
    JSON.stringify([...clip, [800, 145, 70, 90], [810, 178, 64, 64]])
  );
  const out = path.join(tmp, 'output');
  const { evidence } = JSON.parse(run('demo.mjs', out, events));
  assert.deepEqual(
    evidence.map((e) => e.rule),
    ['deferred', 'held', 'carry']
  );
  assert.match(evidence[0].guide, /B0 40 00/);
  assert.deepEqual((await readdir(out)).sort(), [
    'carry.receipt.json',
    'deferred.receipt.json',
    'files.v5',
    'held.receipt.json',
    'policy.json',
  ]);
  for (const { rule, cite } of evidence) {
    const bytes = await readFile(path.join(out, `${rule}.receipt.json`));
    const bundle = JSON.parse(bytes);
    assert.equal(Object.hasOwn(bundle.receipt, 'caller'), false);
    assert.equal(
      cite.bundleSha256,
      `sha256-${createHash('sha256').update(bytes).digest('hex')}`
    );
  }
  const image = path.join(out, 'files.v5');
  const receipt = (verb) =>
    run(
      '../../packages/cli/bin/knolo.mjs',
      'receipt',
      verb,
      'deferred.receipt.json',
      '--pack',
      image
    );
  assert.equal(JSON.parse(receipt('verify')).integrity, 'record-and-replay');
  assert.deepEqual(JSON.parse(receipt('cite')).pack, evidence[0].cite.pack);
  const copy = await readFile(image);
  copy[copy.length - 1] ^= 1;
  await writeFile(image, copy);
  for (const verb of ['verify', 'cite']) {
    assert.throws(
      () => receipt(verb),
      (e) =>
        e.status !== 0 &&
        !e.stdout &&
        /pack byte digest mismatch/i.test(e.stderr)
    );
  }
});
