import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runResearchCli } from '../bin/research.mjs';

test('knolo research package names a missing --source file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-research-input-'));
  const missingSource = path.join(dir, 'missing-source.md');
  const out = path.join(dir, 'research.knolo');

  await assert.rejects(
    () =>
      runResearchCli([
        'package',
        '--question',
        'what changed',
        '--agent',
        'researcher',
        '--out',
        out,
        '--source',
        missingSource,
      ]),
    (error) =>
      error.message ===
      `RESEARCH_PACK_INVALID: ${missingSource} is missing.`
  );
});

test('knolo research package keeps naming every later missing --source file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-research-input-'));
  const firstSource = path.join(dir, 'first.md');
  writeFileSync(firstSource, 'first source text');
  const missingSecond = path.join(dir, 'second.md');
  const out = path.join(dir, 'research.knolo');

  await assert.rejects(
    () =>
      runResearchCli([
        'package',
        '--question',
        'what changed',
        '--agent',
        'researcher',
        '--out',
        out,
        '--source',
        firstSource,
        '--source',
        missingSecond,
      ]),
    (error) =>
      error.message ===
      `RESEARCH_PACK_INVALID: ${missingSecond} is missing.`
  );
});
