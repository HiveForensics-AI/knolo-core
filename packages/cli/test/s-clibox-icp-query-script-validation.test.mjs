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
  '../templates/icp-knowledge-canister/scripts/query.sh'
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

test('query.sh uses LF line endings, passes bash -n, resolves relative KNOLO_BIN, and rejects malformed inputs', (t) => {
  const raw = fs.readFileSync(SCRIPT_PATH, 'utf8');
  assert.equal(raw.includes('\r'), false, 'query.sh must keep LF line endings');

  const bash = findBash();
  if (!bash) {
    t.skip('bash is not available in this environment');
    return;
  }

  const scriptArg = toPosixPath(SCRIPT_PATH);
  const syntax = spawnSync(bash, ['-n', scriptArg], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, syntax.stderr);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'knolo-query-sh-'));
  try {
    const fakeBin = path.join(tmpDir, 'fake-knolo.sh');
    fs.writeFileSync(
      fakeBin,
      '#!/usr/bin/env bash\nprintf "PWD=%s\\n" "$(pwd)"\nprintf "ARG=%s\\n" "$@"\n',
      { mode: 0o755 }
    );
    fs.chmodSync(fakeBin, 0o755);

    // Relative KNOLO_BIN must resolve against caller CWD before cd "$ROOT".
    const okRun = spawnSync(bash, [scriptArg, 'hello world'], {
      cwd: tmpDir,
      encoding: 'utf8',
      env: {
        ...process.env,
        KNOLO_BIN: './fake-knolo.sh',
        CANISTER_NAME: 'my_canister',
        TOP_K: '7',
      },
    });
    assert.equal(okRun.status, 0, okRun.stderr);
    assert.match(
      okRun.stdout,
      /ARG=icp\r?\nARG=query\r?\nARG=hello world\r?\nARG=--canister\r?\nARG=my_canister\r?\nARG=--k\r?\nARG=7/
    );

    // Invalid inputs must fail closed before invoking KNOLO_BIN.
    const badCases = [
      { args: ['one', 'two'], env: {}, pattern: /Usage:/ },
      { args: ['   '], env: {}, pattern: /empty or whitespace-only/ },
      { args: [''], env: {}, pattern: /empty or whitespace-only/ },
      { args: ['--canister'], env: {}, pattern: /must not start with '-'/ },
      {
        args: ['alpha'],
        env: { TOP_K: '0' },
        pattern: /TOP_K must be a positive integer/,
      },
      {
        args: ['alpha'],
        env: { TOP_K: '-3' },
        pattern: /TOP_K must be a positive integer/,
      },
      {
        args: ['alpha'],
        env: { TOP_K: 'abc' },
        pattern: /TOP_K must be a positive integer/,
      },
      {
        args: ['alpha'],
        env: { TOP_K: '4294967296' },
        pattern: /32-bit unsigned integer/,
      },
      {
        args: ['alpha'],
        env: { TOP_K: '99999999999999999999' },
        pattern: /32-bit unsigned integer/,
      },
      {
        args: ['alpha'],
        env: { CANISTER_NAME: '--evil' },
        pattern: /CANISTER_NAME/,
      },
      {
        args: ['alpha'],
        env: { CANISTER_NAME: 'bad name' },
        pattern: /CANISTER_NAME/,
      },
      {
        args: ['alpha'],
        env: { KNOLO_BIN: './does-not-exist.sh' },
        pattern: /not an executable file/,
      },
    ];

    for (const c of badCases) {
      const res = spawnSync(bash, [scriptArg, ...c.args], {
        cwd: tmpDir,
        encoding: 'utf8',
        env: {
          ...process.env,
          KNOLO_BIN: './fake-knolo.sh',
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
