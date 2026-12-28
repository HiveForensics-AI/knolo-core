import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const godot = process.env.GODOT || 'godot';

test('Godot applies the verified rule to the selected frames', (t) => {
  // Use a disposable project with the same workspace dependencies. Only this
  // copy is changed by the bad-pin test.
  const project = mkdtempSync(path.join(here, '.smoke-'));
  t.after(() => rmSync(project, { recursive: true, force: true }));
  for (const name of [
    'project.godot',
    'cue_check.gd',
    'run.gd',
    'rules.mjs',
    'rules.json',
  ]) {
    copyFileSync(path.join(here, name), path.join(project, name));
  }
  const wav = path.join(project, 'sound check.wav');
  const fixture = spawnSync(process.execPath, [
    path.join(here, 'fixture.mjs'),
    wav,
  ]);
  assert.equal(fixture.status, 0, String(fixture.stderr));

  function run(first, end, role, exit, file = wav) {
    const result = spawnSync(
      godot,
      [
        '--headless',
        '--no-header',
        '--path',
        project,
        '--script',
        'res://run.gd',
        '--',
        file,
        String(first),
        String(end),
        role,
      ],
      {
        env: { ...process.env, KNOLO_NODE: process.execPath },
        encoding: 'utf8',
        timeout: 30000,
      }
    );
    if (result.error) throw result.error;
    assert.equal(result.status, exit, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }

  const cancelled = run(800, 1600, 'warning', 2);
  const pcm = readFileSync(wav).subarray(44);
  assert.equal(
    cancelled.pcmSha256,
    createHash('sha256').update(pcm).digest('hex')
  );
  assert.equal(cancelled.mixRate, 8000);
  assert.deepEqual(cancelled.cue, {
    first: 800,
    end: 1600,
    retained: 0,
    verdict: 'LOSS',
  });
  assert.equal(cancelled.track.verdict, 'PASS');
  assert(Math.abs(cancelled.track.retained - 5900 / 7200) < 1e-12);
  assert.match(cancelled.evidence.receiptId, /^qr_[a-f0-9]{24}$/);
  assert.match(cancelled.evidence.stateRoot, /^sha256-[a-f0-9]{64}$/);
  const { lookup } = cancelled.evidence;
  assert.equal(lookup.query, 'warning');
  assert.equal(lookup.start, 0);
  assert.equal(
    lookup.end,
    Buffer.byteLength(JSON.stringify(cancelled.evidence.rule))
  );
  for (const key of ['recordDigest', 'planRoot', 'resultRoot']) {
    assert.match(lookup[key], /^sha256-[a-f0-9]{64}$/);
  }

  const warning = run(2400, 3200, 'warning', 2);
  const ambience = run(2400, 3200, 'ambience', 0);
  assert.equal(warning.cue.retained, 0.375);
  assert.equal(warning.cue.verdict, 'LOSS');
  assert.equal(ambience.cue.retained, 0.375);
  assert.equal(ambience.cue.verdict, 'PASS');
  assert.notEqual(warning.evidence.objectId, ambience.evidence.objectId);
  assert.equal(warning.evidence.sha256, ambience.evidence.sha256);
  const silent = run(7200, 8000, 'warning', 3);
  assert.equal(silent.cue.verdict, 'REVIEW');
  assert.equal(silent.cue.retained, null);

  assert.match(run(0, 8001, 'warning', 1).error, /end frame/);
  assert.match(run(0, '1.5', 'warning', 1).error, /Expected WAV/);
  assert.match(run(0, 100, 'unknown', 1).error, /Choose/);
  const mono = readFileSync(wav);
  mono.writeUInt16LE(1, 22);
  mono.writeUInt32LE(16000, 28);
  mono.writeUInt16LE(2, 32);
  const monoPath = path.join(project, 'mono.wav');
  writeFileSync(monoPath, mono);
  assert.match(run(0, 100, 'warning', 1, monoPath).error, /stereo/);

  const cards = path.join(project, 'rules.json');
  const changed = JSON.parse(readFileSync(cards, 'utf8'));
  changed[0].minPercent = 1;
  writeFileSync(cards, JSON.stringify(changed));
  const refused = run(2400, 3200, 'warning', 1);
  assert.match(refused.error, /No verified rule/);
  assert(!('cue' in refused));
});
