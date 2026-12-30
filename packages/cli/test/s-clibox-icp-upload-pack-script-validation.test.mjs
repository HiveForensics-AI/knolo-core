import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.resolve(
  __dirname,
  '../templates/icp-knowledge-canister/scripts/upload-pack.sh'
);

function findBash() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Git\\bin\\bash.exe',
          'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
          'bash',
        ]
      : ['bash'];
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) return bin;
  }
  return null;
}

function toPosixPath(p) {
  return process.platform === 'win32' ? p.replace(/\\/g, '/') : p;
}

test('upload-pack.sh uses LF endings, resolves relative PACK_PATH/KNOLO_BIN before cd, and rejects empty/malformed inputs', (t) => {
  const raw = fs.readFileSync(SCRIPT_PATH, 'utf8');
  assert.equal(
    raw.includes('\r'),
    false,
    'upload-pack.sh must keep LF line endings'
  );

  const bash = findBash();
  if (!bash) {
    t.skip('bash is not available in this environment');
    return;
  }

  const scriptArg = toPosixPath(SCRIPT_PATH);
  const syntax = spawnSync(bash, ['-n', scriptArg], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-upload-sh-'));
  try {
    const fakeBin = path.join(tmpDir, 'fake-knolo.sh');
    fs.writeFileSync(
      fakeBin,
      '#!/usr/bin/env bash\nprintf "ARG=%s\\n" "$@"\n',
      { mode: 0o755 }
    );
    fs.chmodSync(fakeBin, 0o755);

    const validPack = path.join(tmpDir, 'sample.knolo');
    fs.writeFileSync(validPack, 'KNOLO-PACK-BYTES', 'utf8');

    const emptyPack = path.join(tmpDir, 'empty.knolo');
    fs.writeFileSync(emptyPack, '', 'utf8');

    // Relative PACK_PATH and KNOLO_BIN must resolve against caller CWD before cd "$ROOT".
    const okRun = spawnSync(bash, [scriptArg], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        KNOLO_BIN: './fake-knolo.sh',
        PACK_PATH: './sample.knolo',
        CANISTER_NAME: 'my_canister',
        PACK_LABEL: 'release-v1',
      },
    });
    assert.equal(okRun.status, 0, okRun.stderr);
    assert.match(
      okRun.stdout,
      /ARG=icp\r?\nARG=upload\r?\nARG=.*sample\.knolo\r?\nARG=--canister\r?\nARG=my_canister\r?\nARG=--label\r?\nARG=release-v1/
    );

    // Invalid cases must fail closed before invoking KNOLO_BIN.
    const badCases = [
      { args: ['extra'], env: {}, pattern: /Usage:/ },
      { args: [], env: { PACK_PATH: './empty.knolo' }, pattern: /is empty/ },
      {
        args: [],
        env: { PACK_PATH: './missing.knolo' },
        pattern: /Pack file not found/,
      },
      { args: [], env: { PACK_PATH: '--flag' }, pattern: /PACK_PATH/ },
      { args: [], env: { PACK_LABEL: '   ' }, pattern: /PACK_LABEL/ },
      { args: [], env: { PACK_LABEL: '--evil' }, pattern: /PACK_LABEL/ },
      { args: [], env: { CANISTER_NAME: '--evil' }, pattern: /CANISTER_NAME/ },
      {
        args: [],
        env: { CANISTER_NAME: 'bad name' },
        pattern: /CANISTER_NAME/,
      },
      {
        args: [],
        env: { KNOLO_BIN: './missing-bin.sh' },
        pattern: /not an executable file/,
      },
    ];

    let symlinkCreated = false;
    try {
      fs.symlinkSync(validPack, path.join(tmpDir, 'link.knolo'));
      symlinkCreated = true;
    } catch {
      // Unprivileged Windows environments may disallow symlinks.
    }
    if (symlinkCreated) {
      badCases.push({
        args: [],
        env: { PACK_PATH: './link.knolo' },
        pattern: /must not be a symlink/,
      });
    }

    for (const c of badCases) {
      const res = spawnSync(bash, [scriptArg, ...c.args], {
        cwd: tmpDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          KNOLO_BIN: './fake-knolo.sh',
          PACK_PATH: './sample.knolo',
          ...c.env,
        },
      });
      assert.notEqual(
        res.status,
        0,
        `Expected failure for ${JSON.stringify(c)}`
      );
      assert.match(res.stderr, c.pattern);
      assert.equal(res.stdout, '');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
