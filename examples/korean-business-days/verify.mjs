#!/usr/bin/env node
// Rebuild the Korean business days pack and check it against the receipt that
// ships with this example. No network, no registry, no home directory writes.
//
//   node examples/korean-business-days/verify.mjs
//
// The build is deterministic: the same skill files produce the same image
// bytes, so the pin below must match on every machine.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const PACK = {
  byteSha256:
    'aa16a22f73c50c771bf4088ba8e5637b4f4251a6f9d7d34aea88cd3d0cea74b2',
  stateRoot:
    'sha256-9d686cfca2a5bd707270fcb5104ee938684926a35415f0d224cc177d18723588',
  reference: 'saltdad-blog/korean-business-days@1.0.0',
};

function run(args, env, label) {
  const result = spawnSync(process.execPath, args, {
    cwd: repoRoot,
    env,
    encoding: 'utf8',
  });
  assert.equal(
    result.status,
    0,
    `${label} failed\n${result.stdout}\n${result.stderr}`
  );
  return result.stdout;
}

async function main() {
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-korean-days-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  try {
    const skills = path.join(home, 'skills');
    const managed = path.join(home, 'managed-skills');
    await mkdir(skills, { recursive: true });
    await mkdir(managed, { recursive: true });
    await cp(
      path.join(here, 'skills', 'korean-business-days'),
      path.join(skills, 'korean-business-days'),
      { recursive: true }
    );
    const box = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
    const config = path.join(home, 'box.config.json');
    run(
      [
        box,
        'init',
        '--config',
        config,
        '--skills',
        skills,
        '--managed-skills',
        managed,
        '--agent',
        'pack-verify',
      ],
      env,
      'knolo-box init'
    );
    run([box, 'build', '--config', config], env, 'knolo-box build');

    const image = path.join(home, '.knolo/box/skills.v5');
    const bytes = await readFile(image);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha256, PACK.byteSha256, 'rebuilt image bytes differ from pin');
    const pins = JSON.parse(
      await readFile(path.join(home, '.knolo/box/pins.json'), 'utf8')
    );
    assert.equal(
      pins.scopes.skills.stateRoot,
      PACK.stateRoot,
      'rebuilt state root differs from pin'
    );

    const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
    const bundle = path.join(here, 'receipts/korean-business-days.receipt.json');
    const report = JSON.parse(
      run([cli, 'receipt', 'verify', bundle, '--pack', image], env, 'verify')
    );
    assert.equal(report.ok, true);
    assert.equal(report.byteSha256, PACK.byteSha256);
    assert.equal(report.stateRoot, PACK.stateRoot);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(report.decision, 'allow');

    const answer = JSON.parse(
      run([cli, 'receipt', 'cite', bundle, '--pack', image], env, 'cite')
    );
    assert.equal(answer.version, 'knolo-verified-answer-v1');
    assert.equal(answer.pack.byteSha256, PACK.byteSha256);
    assert.equal(answer.pack.stateRoot, PACK.stateRoot);
    assert.equal(answer.pack.reference, PACK.reference);

    console.log(`image   sha256-${sha256}`);
    console.log(`state   ${PACK.stateRoot}`);
    console.log(`bundle  ${answer.bundleSha256}`);
    console.log('receipt verify and cite: ok');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
