import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { here, run } from './build.mjs';
import { lint } from './lint.mjs';

const cue = (text, end = '01,000') =>
  '1\n00:00:00,000 --> 00:00:' + end + '\n' + text;
const sample = readFileSync(join(here, 'demo.srt'), 'utf8');

test('combining marks, joined emoji, row spaces and exact speed boundary', () => {
  const text = 'ế'.normalize('NFD').repeat(15) + '\n👩‍💻';
  const srt = '\uFEFF' + cue(text).replaceAll('\n', '\r\n');
  assert.deepEqual(lint(srt).findings, []);
  assert.deepEqual(lint(cue(text, '00,999')).findings, [
    { cue: 1, rule: 'SRT02', characters: 17, durationMs: 999 },
  ]);
  assert.deepEqual(lint(cue('A'.repeat(42), '04,000')).findings, []);
  assert.deepEqual(lint(cue('A'.repeat(43), '04,000')).findings, [
    { cue: 1, rule: 'SRT03', row: 1, width: 43 },
  ]);
});

test('nested cues use the latest end, touching intervals do not collide', () => {
  const srt = [
    cue('A', '05,000'),
    '2\n00:00:01,000 --> 00:00:02,000\nB',
    '3\n00:00:03,000 --> 00:00:06,000\nC',
    '4\n00:00:06,000 --> 00:00:07,000\nD',
  ].join('\n\n');
  assert.deepEqual(lint(srt).findings, [
    { cue: 2, rule: 'SRT01', withCue: 1, overlapMs: 1000 },
    { cue: 3, rule: 'SRT01', withCue: 1, overlapMs: 2000 },
  ]);
});

test('reject malformed input instead of silently dropping cues', () => {
  for (const srt of [
    '',
    cue(''),
    cue('x', '00,000'),
    cue('x', '60,999'),
    cue('x', '01.000'),
    cue('<i>x</i>'),
    sample.replace('\n\n2', '\n2'),
    sample.replace('00:00:05,000', '00:00:01,000'),
  ]) {
    assert.throws(() => lint(srt), /plain, ordered SRT/);
  }
});

test('real MCP queries, replay and citation use public rule IDs only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'caption-test-'));
  try {
    const file = join(dir, 'private.srt');
    const out = join(dir, 'review');
    const image = join(out, 'skills.v5');
    const secret = 'UNPUBLISHED_DIALOGUE';
    writeFileSync(file, sample.replace('Sân ga sáng đèn.', secret));
    const args = [join(here, 'run.mjs'), file, out];
    const report = JSON.parse(
      execFileSync(process.execPath, args, { timeout: 60_000 })
    );
    assert.deepEqual(report.findings, [
      { cue: 2, rule: 'SRT01', withCue: 1, overlapMs: 200 },
      { cue: 2, rule: 'SRT02', characters: 23, durationMs: 1000 },
      { cue: 3, rule: 'SRT03', row: 1, width: 53 },
      { cue: 4, rule: 'SRT04', rows: 3 },
    ]);
    for (const name of readdirSync(out)) {
      const bytes = readFileSync(join(out, name));
      assert.ok(!bytes.includes(secret) && !bytes.includes(dir));
    }
    const proof = (cmd, bundle) =>
      JSON.parse(run(dir, 'cli', 'receipt', cmd, bundle, '--pack', image));
    for (const { rule } of report.findings) {
      const bundle = join(out, rule + '.receipt.json');
      const { receipt } = JSON.parse(readFileSync(bundle));
      const evidence = report.citations[rule];
      assert.equal(receipt.query, rule);
      assert.equal(receipt.caller, undefined);
      assert.equal(receipt.returned[0].objectId, evidence.objectId);
      assert.deepEqual(proof('verify', bundle), evidence.verification);
      assert.deepEqual(proof('cite', bundle), evidence.citation);
    }
    const recorded = join(here, 'SRT01.receipt.json');
    assert.equal(proof('verify', recorded).ok, true);
    const changed = JSON.parse(readFileSync(recorded));
    changed.receipt.queryResult.plan.textQuery.terms[0].text = 'srt02';
    const bad = join(dir, 'changed.json');
    writeFileSync(bad, JSON.stringify(changed));
    assert.throws(
      () => proof('verify', bad),
      (e) => e.status > 0
    );
    const retry = spawnSync(process.execPath, args, {
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.match(retry.stderr, /EEXIST/);
    assert.deepEqual(
      JSON.parse(readFileSync(join(out, 'report.json'))),
      report
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
