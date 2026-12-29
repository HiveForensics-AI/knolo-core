import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runFreshnessCli } from '../bin/freshness.mjs';

const cliRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const core = await import(
  pathToFileURL(path.join(cliRoot, '../core/dist/index.js')).href
);

function withTempDir(t, prefix) {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function tryCreateSymlink(target, linkPath, type) {
  try {
    symlinkSync(target, linkPath, type);
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      (error.code === 'EPERM' || error.code === 'EACCES')
    ) {
      return false;
    }
    throw error;
  }
}

test('knolo freshness excludes prior --out receipt across case differences on win32 and refuses invalid UTF-8 at --out', async (t) => {
  const cwd = withTempDir(t, 'knolo-w7-fresh-case-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(
    path.join(docsDir, 'policy.md'),
    'source: docs/policy.md\nowner: security-team\nreview_by: 2027-06-01\n\nPolicy text.\n',
    'utf8'
  );

  const first = await runFreshnessCli(
    ['docs', '--as-of', '2026-12-20', '--out', 'docs/receipt.json', '--json'],
    { core, cwd, print: () => {} }
  );
  assert.equal(first.exitCode, 0);
  assert.equal(first.receipt.entries.length, 1);

  const secondOut =
    process.platform === 'win32' ? 'docs/RECEIPT.JSON' : 'docs/receipt.json';
  const second = await runFreshnessCli(
    ['docs', '--as-of', '2026-12-20', '--out', secondOut, '--json'],
    { core, cwd, print: () => {} }
  );
  assert.equal(second.exitCode, 0);
  assert.equal(second.receipt.entries.length, 1);

  writeFileSync(
    path.join(docsDir, 'bad-utf8.json'),
    Buffer.from([0x7b, 0xff, 0xfe, 0x7d])
  );
  await assert.rejects(
    () =>
      runFreshnessCli(
        [
          'docs',
          '--as-of',
          '2026-12-20',
          '--out',
          'docs/bad-utf8.json',
          '--json',
        ],
        { core, cwd, print: () => {} }
      ),
    /Refusing to overwrite source file at --out/
  );
});

test('knolo freshness canonicalizes --out across symlinked/junctioned parent directories', async (t) => {
  const cwd = withTempDir(t, 'knolo-w7-fresh-dirlink-');
  const realDocs = path.join(cwd, 'real-docs');
  const linkDocs = path.join(cwd, 'link-docs');
  mkdirSync(realDocs, { recursive: true });
  writeFileSync(
    path.join(realDocs, 'guide.md'),
    'source: guide.md\nowner: docs-team\nreview_by: 2027-06-01\n\nGuide.\n',
    'utf8'
  );

  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  if (!tryCreateSymlink(realDocs, linkDocs, linkType)) {
    t.skip('Directory symlink/junction creation is not permitted');
    return;
  }

  const first = await runFreshnessCli(
    [
      'real-docs',
      '--as-of',
      '2026-12-20',
      '--out',
      'real-docs/receipt.json',
      '--json',
    ],
    { core, cwd, print: () => {} }
  );
  assert.equal(first.exitCode, 0);

  const second = await runFreshnessCli(
    [
      'real-docs',
      '--as-of',
      '2026-12-20',
      '--out',
      'link-docs/receipt.json',
      '--json',
    ],
    { core, cwd, print: () => {} }
  );
  assert.equal(second.exitCode, 0);
  assert.equal(second.receipt.entries.length, 1);

  await assert.rejects(
    () =>
      runFreshnessCli(
        [
          'real-docs/guide.md',
          '--as-of',
          '2026-12-20',
          '--out',
          'link-docs/guide.md',
          '--json',
        ],
        { core, cwd, print: () => {} }
      ),
    /Refusing to overwrite the input file with --out/
  );
});

test('knolo freshness verify rejects invalid UTF-8 receipts and refuses dangling symlinks instead of reporting not found', async (t) => {
  const cwd = withTempDir(t, 'knolo-w7-fresh-verify-');

  const invalidReceipt = path.join(cwd, 'invalid-utf8-receipt.json');
  writeFileSync(invalidReceipt, Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d]));
  await assert.rejects(
    () =>
      runFreshnessCli(['verify', 'invalid-utf8-receipt.json'], {
        core,
        cwd,
        print: () => {},
      }),
    /Receipt JSON is invalid/
  );

  const docFile = path.join(cwd, 'note.md');
  writeFileSync(
    docFile,
    'source: note.md\nowner: ops\nreview_by: 2027-06-01\n\nNote.\n',
    'utf8'
  );
  const valid = await runFreshnessCli(
    ['note.md', '--as-of', '2026-12-20', '--out', 'ok.json', '--json'],
    { core, cwd, print: () => {} }
  );
  assert.equal(valid.exitCode, 0);

  const missingTarget = path.join(cwd, 'does-not-exist.json');
  const danglingReceipt = path.join(cwd, 'dangling-receipt.json');
  const danglingPack = path.join(cwd, 'dangling-pack.v5');
  const danglingTarget = path.join(cwd, 'dangling-target.md');

  const linkType = process.platform === 'win32' ? 'file' : undefined;
  if (!tryCreateSymlink(missingTarget, danglingReceipt, linkType)) {
    t.skip('File symlink creation is not permitted without privilege');
    return;
  }
  symlinkSync(missingTarget, danglingPack, linkType);
  symlinkSync(missingTarget, danglingTarget, linkType);

  await assert.rejects(
    () =>
      runFreshnessCli(['verify', 'dangling-receipt.json'], {
        core,
        cwd,
        print: () => {},
      }),
    /Refusing to follow symbolic link/
  );
  await assert.rejects(
    () =>
      runFreshnessCli(['verify', 'ok.json', '--pack', 'dangling-pack.v5'], {
        core,
        cwd,
        print: () => {},
      }),
    /Refusing to follow symbolic link/
  );
  await assert.rejects(
    () =>
      runFreshnessCli(['dangling-target.md', '--as-of', '2026-12-20'], {
        core,
        cwd,
        print: () => {},
      }),
    /Refusing to follow symbolic link/
  );
});
