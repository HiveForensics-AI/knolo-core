import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runFreshnessCli } from '../bin/freshness.mjs';

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = await import(
  pathToFileURL(path.join(cliRoot, '../core/dist/index.js')).href
);

function sourceDir(dir) {
  const docs = path.join(dir, 'docs');
  mkdirSync(docs, { recursive: true });
  writeFileSync(
    path.join(docs, 'source.json'),
    '{"owner":"docs","source":"catalog","review_by":"2027-03-01"}\n'
  );
  return docs;
}

test('knolo freshness names the directory given as --out', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-freshness-out-'));
  const docs = sourceDir(dir);
  const outIsDir = path.join(dir, 'out-dir');
  mkdirSync(outIsDir);
  await assert.rejects(
    () =>
      runFreshnessCli(
        [docs, '--out', outIsDir, '--as-of', '2026-12-27', '--json'],
        { core, cwd: dir }
      ),
    (error) =>
      error.message ===
      `FRESHNESS_OUTPUT: --out ${outIsDir} is a directory, not a file.`
  );
});

test('knolo freshness names an unwritable --out location', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-freshness-out-'));
  const docs = sourceDir(dir);
  const readOnly = path.join(dir, 'read-only');
  mkdirSync(readOnly);
  chmodSync(readOnly, 0o555);
  await assert.rejects(
    () =>
      runFreshnessCli(
        [docs, '--out', path.join(readOnly, 'result.json'), '--as-of', '2026-12-27', '--json'],
        { core, cwd: dir }
      ),
    (error) =>
      error.message.startsWith(`FRESHNESS_OUTPUT: --out `) &&
      error.message.includes('is not writable (EACCES).')
  );
  chmodSync(readOnly, 0o755);
});

test('knolo freshness names a --out parent that is not a directory', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-freshness-out-'));
  const docs = sourceDir(dir);
  const notDir = path.join(dir, 'file-parent');
  writeFileSync(notDir, 'a file in the parent position');
  await assert.rejects(
    () =>
      runFreshnessCli(
        [docs, '--out', path.join(notDir, 'result.json'), '--as-of', '2026-12-27', '--json'],
        { core, cwd: dir }
      ),
    (error) =>
      error.message ===
      `FRESHNESS_OUTPUT: --out ${path.join(notDir, 'result.json')} parent directory is missing or not a directory.`
  );
});
