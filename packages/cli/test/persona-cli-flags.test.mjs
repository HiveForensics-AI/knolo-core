import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { answerPersona, runPersonaCli } from '../bin/persona.mjs';

test('runPersonaCli rejects duplicate single-value flags, whitespace values, flags without command, stray help args, and single-dash unknown flags', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-persona-flags-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dirA = path.join(dir, 'a');
  const dirB = path.join(dir, 'b');

  await assert.rejects(
    () => runPersonaCli(['init', 'demo', '--dir', dirA, '--dir', dirB]),
    /Duplicate persona option "--dir"/
  );
  await assert.rejects(
    () => runPersonaCli(['build', 'demo', '--out', 'a.knolo', '--out', 'b.knolo']),
    /Duplicate persona option "--out"/
  );
  await assert.rejects(
    () =>
      runPersonaCli([
        'eval',
        'demo.knolo',
        '--fixtures',
        'a.json',
        '--fixtures',
        'b.json',
      ]),
    /Duplicate persona option "--fixtures"/
  );
  await assert.rejects(
    () => runPersonaCli(['build', 'demo', '--out', '   ']),
    /Missing --out/
  );
  await assert.rejects(
    () => runPersonaCli(['--out', 'x.knolo']),
    /Unknown persona option "--out" without a persona command/
  );
  await assert.rejects(
    () => runPersonaCli(['help', 'extra']),
    /Unexpected persona argument "extra"/
  );
  await assert.rejects(
    () => runPersonaCli(['help', '--out', 'x.knolo']),
    /Unknown persona option "--out" for help/
  );
  await assert.rejects(
    () => runPersonaCli(['build', 'demo', '-x']),
    /Unknown persona option "-x"/
  );
});

test('answerPersona rejects duplicate chat flags, whitespace values, and unknown single-dash flags', async () => {
  await assert.rejects(
    () =>
      answerPersona([
        'demo.knolo',
        '--model',
        'a',
        '--model',
        'b',
        '--evidence',
      ]),
    /Duplicate persona option "--model"/
  );
  await assert.rejects(
    () => answerPersona(['demo.knolo', '--base-url', '   ', '--evidence']),
    /Missing --base-url/
  );
  await assert.rejects(
    () => answerPersona(['demo.knolo', '-x', '--evidence']),
    /Unknown persona option "-x"/
  );
});
