import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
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

test('runFreshnessCli refuses non-regular --out targets and symlinked config/outputs', async (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-hardening-');
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir, { recursive: true });
  writeFileSync(
    path.join(docsDir, 'ok.md'),
    '---\nreview_by: 2027-06-01\nowner: ops\nsource: docs/ok.md\n---\n\nReady.\n',
    'utf8'
  );

  const existingDir = path.join(cwd, 'out-dir');
  mkdirSync(existingDir, { recursive: true });
  await assert.rejects(
    () =>
      runFreshnessCli(['docs', '--as-of', '2026-12-20', '--out', 'out-dir'], {
        core,
        cwd,
        print() {},
      }),
    /regular file/
  );

  const target = path.join(cwd, 'protected.txt');
  writeFileSync(target, 'keep-me', 'utf8');
  const outLink = path.join(cwd, 'receipt-link.json');
  let canSymlink = true;
  try {
    symlinkSync(target, outLink);
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      (err.code === 'EPERM' || err.code === 'EACCES')
    ) {
      canSymlink = false;
    } else {
      throw err;
    }
  }
  if (canSymlink) {
    await assert.rejects(
      () =>
        runFreshnessCli(
          ['docs', '--as-of', '2026-12-20', '--out', 'receipt-link.json'],
          { core, cwd, print() {} }
        ),
      /symbolic link/
    );
    assert.equal(readFileSync(target, 'utf8'), 'keep-me');

    const realCfg = path.join(cwd, 'real.config.json');
    writeFileSync(
      realCfg,
      JSON.stringify({ sources: [{ path: 'docs' }] }),
      'utf8'
    );
    symlinkSync(realCfg, path.join(cwd, 'knolo.config.json'));
    await assert.rejects(
      () =>
        runFreshnessCli(['--as-of', '2026-12-20'], {
          core,
          cwd,
          print() {},
        }),
      /symbolic link/
    );
  }
});

test('runFreshnessCli renders large finding tables without stack overflow and handles invalid JSON safely', async (t) => {
  const cwd = withTempDir(t, 'knolo-freshness-large-');
  const claims = new Array(75_000);
  for (let i = 0; i < claims.length; i += 1) {
    claims[i] = {
      id: `c-${i}`,
      review_by: '2020-01-01',
      owner: 'ops',
      source: 'docs/claims.json',
    };
  }
  writeFileSync(path.join(cwd, 'claims.json'), JSON.stringify(claims), 'utf8');

  let printed = '';
  const result = await runFreshnessCli(
    ['claims.json', '--as-of', '2026-12-20'],
    {
      core,
      cwd,
      print(msg) {
        printed = msg;
      },
    }
  );
  assert.equal(result.exitCode, 1);
  assert.match(printed, /^freshness failed/m);
  assert.match(printed, /c-74999/);

  writeFileSync(path.join(cwd, 'broken.json'), '{bad json', 'utf8');
  await assert.rejects(
    () =>
      runFreshnessCli(['verify', 'broken.json'], {
        core,
        cwd,
        print() {},
      }),
    /Receipt JSON is invalid/
  );
});

test('freshness.mjs avoids spread Math.max and instanceof Error brand checks', () => {
  const src = readFileSync(path.join(cliRoot, 'bin/freshness.mjs'), 'utf8');
  assert.equal(src.includes('instanceof Error'), false);
  assert.equal(/\bMath\.max\s*\([^)]*\.\.\./.test(src), false);
});
