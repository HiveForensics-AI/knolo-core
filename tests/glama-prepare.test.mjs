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

test('loadGlamaDocs skips subdirectories ending in .md, enforces deterministic order, and rejects invalid UTF-8', async () => {
  const { loadGlamaDocs } = await import('../examples/glama/prepare.mjs');
  await assert.rejects(() => loadGlamaDocs(''), TypeError);
  await assert.rejects(() => loadGlamaDocs(null), TypeError);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-glama-prep-'));
  try {
    mkdirSync(path.join(dir, 'nested.md'));
    await assert.rejects(() => loadGlamaDocs(dir), /No markdown files found/i);

    writeFileSync(path.join(dir, 'z-guide.md'), '# Z\nLast doc\n', 'utf8');
    writeFileSync(path.join(dir, 'a-guide.md'), '# A\nFirst doc\n', 'utf8');
    const docs = await loadGlamaDocs(dir);
    assert.equal(docs.length, 2);
    assert.deepEqual(
      docs.map((d) => d.meta.source),
      ['a-guide.md', 'z-guide.md']
    );

    // Invalid UTF-8 bytes must fail closed instead of silently substituting U+FFFD.
    writeFileSync(path.join(dir, 'bad.md'), Buffer.from([0xff, 0xfe, 0x80]));
    await assert.rejects(() => loadGlamaDocs(dir), TypeError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
