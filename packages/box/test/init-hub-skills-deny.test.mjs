import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { initBox } from '../dist/index.js';

async function tempHome(t) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-hub-deny-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  return home;
}

function init(home, hubSkills) {
  return initBox({
    configPath: path.join(home, 'box.json'),
    roots: [home],
    home,
    env: {},
    tolerant: true,
    hubSkills,
  });
}

test('init does not create a denied --hub-skills directory before refusing it', async (t) => {
  const home = await tempHome(t);
  await mkdir(path.join(home, '.ssh'));
  const cases = [
    // The denied parent exists. Only the tail would be created.
    {
      hub: path.join(home, '.ssh', 'knolo', 'skills'),
      created: path.join(home, '.ssh', 'knolo'),
    },
    // Nothing exists yet. The whole denied tree would be created.
    {
      hub: path.join(home, '.aws', 'skills'),
      created: path.join(home, '.aws'),
    },
    // .knolo/skills is allowed only when its parent is not denied.
    {
      hub: path.join(home, 'repo', '.git', '.knolo', 'skills'),
      created: path.join(home, 'repo'),
    },
  ];
  for (const { hub, created } of cases) {
    await assert.rejects(init(home, hub), {
      name: 'BoxError',
      code: 'BOX_CONFIG',
      message: /resolves to a denied path/,
    });
    assert.equal(existsSync(created), false, created);
  }
  assert.equal(existsSync(path.join(home, 'box.json')), false);
});

test('init checks where a linked --hub-skills parent leads before mkdir', async (t) => {
  const home = await tempHome(t);
  const secrets = path.join(home, '.ssh');
  await mkdir(secrets);
  const link = path.join(home, 'linked');
  try {
    await symlink(secrets, link, 'junction');
  } catch (error) {
    t.skip(`cannot create a directory link here: ${error.code}`);
    return;
  }
  await assert.rejects(init(home, path.join(link, 'skills')), {
    code: 'BOX_CONFIG',
    message: /resolves to a denied path/,
  });
  assert.equal(existsSync(path.join(secrets, 'skills')), false);
});

test('init still creates and records an allowed --hub-skills directory', async (t) => {
  const home = await tempHome(t);
  const hub = path.join(home, '.knolo', 'skills');
  const result = await init(home, hub);
  assert.deepEqual(result.scopes.skills.roots, [await realpath(hub)]);
});
