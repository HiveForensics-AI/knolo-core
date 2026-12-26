import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPack, mountPack, query } from '../dist/index.js';
import {
  corpus,
  parseOutputPath,
  queryTermForCorpus,
} from '../scripts/benchmark-vqf-postings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(here, '../scripts/benchmark-vqf-postings.mjs');

test('queryTermForCorpus selects a term that produces real hits on every benchmark corpus including enterprise', async () => {
  for (const name of [
    'low-redundancy',
    'enterprise',
    'repetitive',
    'repository',
  ]) {
    const documents = corpus(name, 8, 20260916);
    const term = queryTermForCorpus(name, documents);
    const pack = await mountPack({ src: await buildPack(documents) });
    const hits = query(pack, term, {
      topK: 5,
      queryExpansion: { enabled: false },
    });
    assert.ok(
      hits.length > 0,
      `expected non-empty query hits for corpus ${name} with term ${term}`
    );
  }
});

test('parseOutputPath rejects flag-like, blank, and NUL-containing output targets', () => {
  for (const bad of ['--help', '-x', '', '   ', 'out\0.json']) {
    assert.throws(
      () => parseOutputPath(['node', 'script.mjs', '--output', bad]),
      /Usage:/
    );
  }
  assert.ok(
    parseOutputPath([
      'node',
      'script.mjs',
      '--output',
      'out/report.json',
    ]).endsWith('report.json')
  );
});

test('benchmark-vqf-postings CLI rejects existing output target upfront', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-vqf-postings-'));
  try {
    const existing = path.join(dir, 'existing.json');
    writeFileSync(existing, '{}\n', 'utf8');
    assert.throws(
      () =>
        execFileSync(process.execPath, [scriptPath, '--output', existing], {
          cwd: dir,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      /already exists|EEXIST/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
