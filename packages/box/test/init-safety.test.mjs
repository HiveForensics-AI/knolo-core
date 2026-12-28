import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadBoxConfig } from '../dist/config.js';
import { BoxError } from '../dist/errors.js';
import { initBox } from '../dist/init.js';

async function makeWorkspace(prefix) {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  const home = path.join(root, 'home');
  const workspace = path.join(root, 'ws');
  await mkdir(path.join(workspace, 'agent-data', 'workflows'), {
    recursive: true,
  });
  await mkdir(path.join(workspace, 'agent-data', 'managed-skills', 'skills'), {
    recursive: true,
  });
  await mkdir(home, { recursive: true });
  return {
    root,
    home,
    workspace,
    configPath: path.join(home, '.knolo', 'box.json'),
  };
}

test('initBox refuses denied or non-directory hubSkills BEFORE creating any directory on disk', async (t) => {
  const { root, home, workspace, configPath } = await makeWorkspace(
    'knolo-box-init-hub-'
  );
  t.after(() => rm(root, { recursive: true, force: true }));

  const deniedSecrets = path.join(root, 'secrets', 'hub-skills');
  await assert.rejects(
    () =>
      initBox({
        configPath,
        roots: [workspace],
        home,
        hubSkills: deniedSecrets,
      }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  assert.equal(existsSync(path.join(root, 'secrets')), false);

  const deniedKnolo = path.join(root, '.knolo', 'box');
  await assert.rejects(
    () =>
      initBox({
        configPath,
        roots: [workspace],
        home,
        hubSkills: deniedKnolo,
      }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );
  assert.equal(existsSync(deniedKnolo), false);

  const regularFile = path.join(root, 'not-a-dir');
  await writeFile(regularFile, 'plain file', 'utf8');
  await assert.rejects(
    () =>
      initBox({
        configPath,
        roots: [workspace],
        home,
        hubSkills: regularFile,
      }),
    (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
  );

  for (const badHub of ['', '   ', path.join(root, 'a\0b'), 123]) {
    await assert.rejects(
      () =>
        initBox({
          configPath,
          roots: [workspace],
          home,
          hubSkills: badHub,
        }),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }
});

test(
  'initBox refuses symlink configPath (dangling or live) and FIFO configPath without hanging or following links',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { root, home, workspace } = await makeWorkspace(
      'knolo-box-init-sym-'
    );
    t.after(() => rm(root, { recursive: true, force: true }));

    const outside = path.join(root, 'outside.json');
    const danglingLink = path.join(root, 'dangling-box.json');
    await symlink(outside, danglingLink);

    await assert.rejects(
      () => initBox({ configPath: danglingLink, roots: [workspace], home }),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
    assert.equal(existsSync(outside), false);

    await writeFile(outside, '{"sentinel":true}\n', 'utf8');
    await assert.rejects(
      () =>
        initBox({
          configPath: danglingLink,
          roots: [workspace],
          home,
          force: true,
        }),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
    assert.equal(await readFile(outside, 'utf8'), '{"sentinel":true}\n');

    const fifoPath = path.join(root, 'box.fifo');
    execFileSync('mkfifo', [fifoPath]);
    await assert.rejects(
      () => initBox({ configPath: fifoPath, roots: [workspace], home }),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }
);

test('initBox rejects non-string agentId, repairs invalid fields during --merge, and snapshots request fields once', async (t) => {
  const { root, home, workspace, configPath } = await makeWorkspace(
    'knolo-box-init-merge-'
  );
  t.after(() => rm(root, { recursive: true, force: true }));

  // Non-string agentId values must not coerce through RegExp.prototype.test.
  for (const badAgentId of [123, ['box'], { toString: () => 'box' }]) {
    await assert.rejects(
      () =>
        initBox({
          configPath,
          roots: [workspace],
          home,
          agentId: badAgentId,
        }),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }

  // Invalid configPath, home, revoked Proxy request/roots, or sparse/blank roots fail closed.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const sparseRoots = new Array(1);
  for (const badReq of [
    null,
    revoked,
    { configPath, roots: revoked, home },
    { configPath: '   ', roots: [workspace], home },
    { configPath, roots: [workspace], home: '' },
    { configPath, roots: sparseRoots, home },
    { configPath, roots: ['   '], home },
    { configPath, roots: [path.join(root, 'a\0b')], home },
  ]) {
    await assert.rejects(
      () => initBox(badReq),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }

  // Merge repairs malformed fields while keeping valid top-level custom fields and producing a loadable config.
  await mkdir(path.dirname(configPath), { recursive: true });
  const validFilesRoot = path.join(root, 'valid-files');
  await mkdir(validFilesRoot, { recursive: true });
  await writeFile(
    configPath,
    JSON.stringify({
      output: '   ',
      grokHome: '',
      agents: ['..', 'bad/id'],
      agentId: '..',
      autoRebuild: 'yes',
      sessionId: 123,
      note: 'keep',
      scopes: {
        files: { roots: ['   ', `${validFilesRoot}\0bad`, validFilesRoot] },
        unknownScope: { roots: [validFilesRoot] },
      },
    }),
    'utf8'
  );

  await initBox({
    configPath,
    roots: [workspace],
    home,
    merge: true,
  });
  const saved = JSON.parse(await readFile(configPath, 'utf8'));
  assert.equal(saved.note, 'keep');
  assert.deepEqual(saved.agents, ['box']);
  assert.equal('agentId' in saved, false);
  assert.equal('autoRebuild' in saved, false);
  assert.equal('sessionId' in saved, false);
  assert.equal('unknownScope' in saved.scopes, false);
  assert.deepEqual(saved.scopes.files.roots, [validFilesRoot]);
  const loaded = await loadBoxConfig(configPath, process.env, home);
  assert.deepEqual(loaded.agents, ['box']);

  // Getter TOCTOU on request.force must read only once and not bypass overwrite protection.
  let forceReads = 0;
  const toctouReq = { configPath, roots: [workspace], home };
  Object.defineProperty(toctouReq, 'force', {
    enumerable: true,
    get() {
      forceReads += 1;
      return forceReads === 2;
    },
  });
  await assert.rejects(() => initBox(toctouReq), /Pass --force to replace it/i);
  assert.equal(forceReads, 1);

  // Inherited prototype force=true on request must be ignored.
  const inheritedForce = Object.assign(Object.create({ force: true }), {
    configPath,
    roots: [workspace],
    home,
  });
  await assert.rejects(
    () => initBox(inheritedForce),
    /Pass --force to replace it/i
  );
});
