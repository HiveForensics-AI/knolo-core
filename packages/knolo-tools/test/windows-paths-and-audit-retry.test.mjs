import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';
import {
  WINDOWS_FS_RETRY_MS,
  isAbsolutePath,
  renameWithWindowsRetry,
  unlinkWithWindowsRetry,
} from '../dist/windows.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeErrno(code, message = `synthetic ${code}`) {
  const error = new Error(message);
  error.code = code;
  return error;
}

test('isAbsolutePath requires fully qualified Windows drive or UNC paths and rejects NUL bytes', () => {
  for (const valid of [
    'C:\\',
    'C:/',
    'C:\\Users\\alice\\notes',
    'c:/Users/alice/notes',
    'D:\\',
    '\\\\fileserver\\share',
    '\\\\fileserver\\share\\notes',
    '\\\\fileserver\\My Share\\notes',
    '//fileserver/share',
    '//fileserver/share/notes',
    '\\\\?\\C:\\very\\long\\path',
    '\\\\?\\UNC\\fileserver\\share',
    '\\\\?\\UNC\\fileserver\\share\\notes',
  ]) {
    assert.equal(
      isAbsolutePath(valid, 'win32'),
      true,
      `expected valid Windows path: ${valid}`
    );
  }

  for (const invalid of [
    '',
    'notes',
    './notes',
    'C:',
    'C:foo',
    'C:relative\\notes',
    '/foo',
    '/tmp/notes',
    '\\foo',
    '\\Users\\alice\\notes',
    '\\\\fileserver',
    '\\\\fileserver\\',
    '\\\\fileserver\\ ',
    '\\\\fileserver\\ \\dir',
    '\\\\ \\share',
    '//fileserver',
    '//fileserver/',
    '//fileserver/ ',
    '/\\fileserver\\share',
    '\\/fileserver/share',
    '\\\\\\share\\notes',
    '//fileserver//share',
    '\\\\..\\share',
    '\\\\fileserver\\.',
    '\\\\fileserver\\..',
    '\\\\fileserver\\.\\dir',
    '\\\\?\\',
    '\\\\?\\C:',
    '\\\\?\\C:foo',
    '\\\\?\\C:/foo',
    '\\\\?\\C:relative',
    '\\\\?\\UNC\\fileserver',
    '\\\\?\\UNC\\fileserver\\',
    '\\\\?\\UNC\\fileserver\\ ',
    '\\\\?\\UNC\\ \\share',
    '\\\\?\\UNC\\.\\share',
    '\\\\?\\UNC\\fileserver\\..',
    '\\\\?\\UNC\\fileserver\\share/bad',
    '\\\\.\\COM1',
    '\\\\.\\pipe\\foo',
    '//./pipe/foo',
    '//?/C:/foo',
    'C:\\notes\0evil',
    '\\\\fileserver\\share\\notes\0evil',
  ]) {
    assert.equal(
      isAbsolutePath(invalid, 'win32'),
      false,
      `expected invalid Windows path: ${JSON.stringify(invalid)}`
    );
  }

  assert.equal(isAbsolutePath('/foo', 'linux'), true);
  assert.equal(isAbsolutePath('/tmp/notes', 'linux'), true);
  assert.equal(isAbsolutePath('/tmp/notes', 'darwin'), true);
  assert.equal(isAbsolutePath('\\foo', 'linux'), false);
  assert.equal(isAbsolutePath('relative/notes', 'linux'), false);
  assert.equal(isAbsolutePath('/tmp/notes\0evil', 'linux'), false);
  assert.equal(isAbsolutePath('', 'linux'), false);
  assert.equal(isAbsolutePath(null, 'win32'), false);
  assert.equal(isAbsolutePath(undefined, 'linux'), false);
});

test('KnoloOpenClawService rejects non-qualified Windows sourceRoots and ignores non-qualified grokHome', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-win-paths-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'tools-win-paths-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Windows path validation check.'),
        meta: { path: 'notes.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'files.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  const notesDir = path.join(root, 'notes');
  await mkdir(notesDir, { recursive: true });
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const digest = sha256(image.bytes);

  const invalidRoots =
    process.platform === 'win32'
      ? [
          '/tmp/notes',
          '\\Users\\alice\\notes',
          'C:relative\\notes',
          '\\\\server',
          '\\\\server\\',
          '\\\\.\\COM1',
          `${notesDir}\0evil`,
        ]
      : ['relative/notes', `${notesDir}\0evil`];

  for (const badRoot of invalidRoots) {
    await assert.rejects(
      () =>
        KnoloOpenClawService.create({
          auditDir,
          mounts: [
            {
              id: 'files',
              path: imagePath,
              sha256: digest,
              stateRoot: image.stateRoot,
              policyPath,
              agents: ['mcp'],
              principal: 'mcp:reader',
              sourceRoots: [badRoot],
            },
          ],
        }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /source roots must be absolute paths/.test(error.message),
      `expected rejection for sourceRoot ${JSON.stringify(badRoot)}`
    );
  }

  // A non-qualified grokHome must be omitted rather than forwarded into
  // @knolo/box freshness checks.
  const badGrokHome =
    process.platform === 'win32'
      ? '\\drive-relative-grok-home'
      : 'relative-grok-home';
  const service = await KnoloOpenClawService.create({
    auditDir,
    grokHome: badGrokHome,
    mounts: [
      {
        id: 'files',
        path: imagePath,
        sha256: digest,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
        builtAt: '2026-12-24T00:00:00.000Z',
        sourceDigest: '0'.repeat(64),
        sourceRoots: [notesDir],
      },
    ],
  });
  const status = await service.statusWithFreshness({ agentId: 'mcp' });
  assert.equal(status.length, 1);
  assert.equal('stale' in status[0], false);
  assert.equal('builtAt' in status[0], false);
});

test('renameWithWindowsRetry retries transient EPERM/EACCES/EBUSY on win32 and succeeds', async () => {
  const transientCodes = ['EPERM', 'EACCES', 'EBUSY'];
  let attempts = 0;
  const sleeps = [];
  let assertCalls = 0;

  await renameWithWindowsRetry('a.tmp', 'a.json', {
    platform: 'win32',
    assertCurrent: () => {
      assertCalls += 1;
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    renameFn: async () => {
      const code = transientCodes[attempts];
      attempts += 1;
      if (code) throw makeErrno(code);
    },
  });

  assert.equal(attempts, 4);
  assert.equal(assertCalls, 4);
  assert.deepEqual(sleeps, WINDOWS_FS_RETRY_MS.slice(0, 3));
});

test('unlinkWithWindowsRetry retries transient EPERM/EACCES/EBUSY on win32 and stops on assertCurrent failure', async () => {
  let attempts = 0;
  const sleeps = [];

  await unlinkWithWindowsRetry('old.json', {
    platform: 'win32',
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    unlinkFn: async () => {
      attempts += 1;
      if (attempts === 1) throw makeErrno('EBUSY');
      if (attempts === 2) throw makeErrno('EPERM');
    },
  });

  assert.equal(attempts, 3);
  assert.deepEqual(sleeps, WINDOWS_FS_RETRY_MS.slice(0, 2));

  // If assertCurrent throws during retry, the stale operation aborts at once.
  let guardAttempts = 0;
  let unlinkCalls = 0;
  await assert.rejects(
    () =>
      unlinkWithWindowsRetry('old.json', {
        platform: 'win32',
        sleep: async () => {},
        assertCurrent: () => {
          guardAttempts += 1;
          if (guardAttempts === 2) {
            throw new Error('snapshot invalidated mid-retry');
          }
        },
        unlinkFn: async () => {
          unlinkCalls += 1;
          throw makeErrno('EPERM');
        },
      }),
    /snapshot invalidated mid-retry/
  );
  assert.equal(unlinkCalls, 1);
});

test('Windows retry helpers do not retry on POSIX, non-transient errors, or past the retry budget', async () => {
  let posixAttempts = 0;
  await assert.rejects(
    () =>
      renameWithWindowsRetry('a.tmp', 'a.json', {
        platform: 'linux',
        sleep: async () => {
          throw new Error('should not sleep on POSIX');
        },
        renameFn: async () => {
          posixAttempts += 1;
          throw makeErrno('EPERM');
        },
      }),
    { code: 'EPERM' }
  );
  assert.equal(posixAttempts, 1);

  let nonTransientAttempts = 0;
  await assert.rejects(
    () =>
      unlinkWithWindowsRetry('missing.json', {
        platform: 'win32',
        sleep: async () => {
          throw new Error('should not sleep on ENOENT');
        },
        unlinkFn: async () => {
          nonTransientAttempts += 1;
          throw makeErrno('ENOENT');
        },
      }),
    { code: 'ENOENT' }
  );
  assert.equal(nonTransientAttempts, 1);

  // Null-prototype error objects with a string busy code retry cleanly, while
  // non-string codes, primitives, and throwing getters do not retry.
  let nullProtoAttempts = 0;
  await renameWithWindowsRetry('a.tmp', 'a.json', {
    platform: 'win32',
    sleep: async () => {},
    renameFn: async () => {
      nullProtoAttempts += 1;
      if (nullProtoAttempts === 1) {
        const err = Object.create(null);
        err.code = 'EPERM';
        throw err;
      }
    },
  });
  assert.equal(nullProtoAttempts, 2);

  for (const exotic of [
    'EPERM',
    null,
    { code: 123 },
    { code: { toString: () => 'EPERM' } },
    Object.defineProperty({}, 'code', {
      get() {
        throw new Error('getter explosion');
      },
    }),
  ]) {
    let attempts = 0;
    await assert.rejects(
      () =>
        renameWithWindowsRetry('a.tmp', 'a.json', {
          platform: 'win32',
          sleep: async () => {
            throw new Error('should not sleep for exotic non-errno throw');
          },
          renameFn: async () => {
            attempts += 1;
            throw exotic;
          },
        }),
      (caught) => caught === exotic
    );
    assert.equal(attempts, 1);
  }

  let exhaustedAttempts = 0;
  const sleeps = [];
  await assert.rejects(
    () =>
      renameWithWindowsRetry('a.tmp', 'a.json', {
        platform: 'win32',
        sleep: async (ms) => {
          sleeps.push(ms);
        },
        renameFn: async () => {
          exhaustedAttempts += 1;
          throw makeErrno('EBUSY');
        },
      }),
    { code: 'EBUSY' }
  );
  assert.equal(exhaustedAttempts, WINDOWS_FS_RETRY_MS.length + 1);
  assert.deepEqual(sleeps, [...WINDOWS_FS_RETRY_MS]);
});

test('KnoloOpenClawService cleans up temporary receipt files when assertCurrent aborts before rename', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-cleanup-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'tools-cleanup-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('audit cleanup verification payload'),
        meta: { path: 'notes.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'files.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const digest = sha256(image.bytes);

  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'files',
        path: imagePath,
        sha256: digest,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });

  // Trigger assertCurrent failure right before renameWithWindowsRetry commits
  // the written temporary file (3rd assertCurrent call in writeReceiptUnlocked).
  let searchGuards = 0;
  await assert.rejects(
    () =>
      service.search({ query: 'audit cleanup' }, { agentId: 'mcp' }, () => {
        searchGuards += 1;
        if (searchGuards === 3) {
          throw new Error('search snapshot stale before rename');
        }
      }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'AUDIT_UNAVAILABLE' &&
      /search snapshot stale before rename/.test(error.message)
  );
  assert.deepEqual(await readdir(auditDir), []);

  let evidenceGuards = 0;
  await assert.rejects(
    () =>
      service.writeEvidenceReceipt(
        {
          imageId: 'files',
          byteSha256: digest,
          stateRoot: image.stateRoot,
          caller: { agentId: 'mcp' },
          tool: 'knolo_kar_verify',
          graphSha256: null,
          outcome: { ok: true },
        },
        () => {
          evidenceGuards += 1;
          if (evidenceGuards === 3) {
            throw new Error('evidence snapshot stale before rename');
          }
        }
      ),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'AUDIT_UNAVAILABLE' &&
      /evidence snapshot stale before rename/.test(error.message)
  );
  assert.deepEqual(await readdir(auditDir), []);
});

test('renameWithWindowsRetry and unlinkWithWindowsRetry work end-to-end on real files', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-fs-retry-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const src = path.join(root, '.staging.tmp');
  const dst = path.join(root, 'qr_0123456789abcdef01234567.json');
  await writeFile(src, '{"ok":true}\n');
  await renameWithWindowsRetry(src, dst);
  assert.equal(await readFile(dst, 'utf8'), '{"ok":true}\n');
  await unlinkWithWindowsRetry(dst);
  await assert.rejects(() => readFile(dst, 'utf8'), { code: 'ENOENT' });
});
