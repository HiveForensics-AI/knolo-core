import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'examples/glama/prepare.mjs');
const pinsPath = path.join(repoRoot, 'examples/glama/pins.json');

test('glama prepare rejects unknown CLI arguments without rewriting artifacts', () => {
  const beforePins = readFileSync(pinsPath, 'utf8');
  for (const badArgs of [['--help'], ['--unknown'], ['extra']]) {
    assert.throws(
      () =>
        execFileSync(process.execPath, [scriptPath, ...badArgs], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      /Usage: node examples\/glama\/prepare\.mjs/
    );
  }
  assert.equal(readFileSync(pinsPath, 'utf8'), beforePins);
});

test('loadGlamaDocs skips subdirectories ending in .md and fails when no .md files exist', async () => {
  const { loadGlamaDocs } = await import('../examples/glama/prepare.mjs');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-glama-prep-'));
  try {
    mkdirSync(path.join(dir, 'nested.md'));
    await assert.rejects(() => loadGlamaDocs(dir), /No markdown files found/i);

    writeFileSync(path.join(dir, 'guide.md'), '# Guide\nHello world\n', 'utf8');
    const docs = await loadGlamaDocs(dir);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].meta.source, 'guide.md');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
