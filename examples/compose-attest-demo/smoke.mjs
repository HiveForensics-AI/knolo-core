import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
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
const repoRoot = path.resolve(here, '../..');
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

function runNode(bin, args, env = {}) {
  const res = spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return res;
}

function buildPack(workDir, name, skillsDir) {
  const home = path.join(workDir, `${name}-home`);
  const managed = path.join(home, 'managed-skills');
  const configPath = path.join(home, 'box.config.json');
  mkdirSync(managed, { recursive: true });
  const env = { HOME: home, USERPROFILE: home };

  const initRes = runNode(
    boxBin,
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skillsDir,
      '--managed-skills',
      managed,
      '--agent',
      name,
      '--force',
    ],
    env
  );
  assert.equal(initRes.status, 0, initRes.stderr);

  const buildRes = runNode(boxBin, ['build', '--config', configPath], env);
  assert.equal(buildRes.status, 0, buildRes.stderr);

  const outImage = path.join(workDir, `${name}.v5`);
  copyFileSync(path.join(home, '.knolo/box/skills.v5'), outImage);

  const inspectRes = runNode(cliBin, ['inspect', outImage]);
  assert.equal(inspectRes.status, 0, inspectRes.stderr);
  const inspected = JSON.parse(inspectRes.stdout);
  return { imagePath: outImage, stateRoot: inspected.stateRoot };
}

test('compose-and-attest demo cites two upstream Apache-2.0 packs without changing their stateRoots', () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'knolo-compose-demo-'));
  try {
    const sol = buildPack(
      work,
      'sol-checks',
      path.join(here, 'packs/sol-checks')
    );
    const evm = buildPack(
      work,
      'evm-checks',
      path.join(here, 'packs/evm-checks')
    );
    const derived = buildPack(
      work,
      'derived-bridge',
      path.join(here, 'packs/derived-bridge')
    );

    assert.ok(sol.stateRoot.startsWith('sha256-'));
    assert.ok(evm.stateRoot.startsWith('sha256-'));
    assert.ok(derived.stateRoot.startsWith('sha256-'));
    assert.notEqual(sol.stateRoot, evm.stateRoot);
    assert.notEqual(derived.stateRoot, sol.stateRoot);

    const membersPath = path.join(work, 'members.json');
    writeFileSync(
      membersPath,
      `${JSON.stringify(
        {
          format: 'composition-members-1',
          version: 1,
          members: [
            { alias: 'sol-checks', kind: 'v5-image', path: sol.imagePath },
            { alias: 'evm-checks', kind: 'v5-image', path: evm.imagePath },
          ],
        },
        null,
        2
      )}\n`
    );

    const compDir = path.join(work, 'composition');
    const createRes = runNode(cliBin, [
      'compose',
      'create',
      '--members',
      membersPath,
      '--host',
      derived.imagePath,
      '--out',
      compDir,
    ]);
    assert.equal(createRes.status, 0, createRes.stderr);
    const compJson = JSON.parse(
      readFileSync(path.join(compDir, 'composition.json'), 'utf8')
    );
    assert.equal(compJson.host.stateRoot, derived.stateRoot);
    assert.equal(compJson.members.length, 2);
    const solMember = compJson.members.find((m) => m.alias === 'sol-checks');
    const evmMember = compJson.members.find((m) => m.alias === 'evm-checks');
    assert.equal(solMember?.stateRoot, sol.stateRoot);
    assert.equal(evmMember?.stateRoot, evm.stateRoot);
    assert.notEqual(compJson.compositionRoot, derived.stateRoot);

    const verifyComp = runNode(cliBin, ['compose', 'verify', compDir]);
    assert.equal(verifyComp.status, 0, verifyComp.stderr);
    assert.match(verifyComp.stdout, /VERIFIED/);

    const attPath = path.join(compDir, 'attestation.json');
    const attestCreate = runNode(cliBin, [
      'attest',
      'create',
      '--composition',
      compDir,
      '--subject',
      'composition',
      '--statement',
      'cited',
      '--out',
      attPath,
    ]);
    assert.equal(attestCreate.status, 0, attestCreate.stderr);

    const attestVerify = runNode(cliBin, [
      'attest',
      'verify',
      attPath,
      '--composition',
      compDir,
    ]);
    assert.equal(attestVerify.status, 0, attestVerify.stderr);

    // Re-inspect upstream & derived images to prove their stateRoots never changed.
    assert.equal(
      JSON.parse(runNode(cliBin, ['inspect', sol.imagePath]).stdout).stateRoot,
      sol.stateRoot
    );
    assert.equal(
      JSON.parse(runNode(cliBin, ['inspect', evm.imagePath]).stdout).stateRoot,
      evm.stateRoot
    );
    assert.equal(
      JSON.parse(runNode(cliBin, ['inspect', derived.imagePath]).stdout)
        .stateRoot,
      derived.stateRoot
    );

    // Flip one byte in a copied member and confirm compose verify fails closed.
    const memberCopy = path.join(compDir, 'members/sol-checks.knolo');
    const copyBytes = readFileSync(memberCopy);
    copyBytes[copyBytes.length - 1] ^= 1;
    writeFileSync(memberCopy, copyBytes);
    const tamperedVerify = runNode(cliBin, ['compose', 'verify', compDir]);
    assert.notEqual(tamperedVerify.status, 0);
    assert.match(
      tamperedVerify.stdout + tamperedVerify.stderr,
      /COMPOSITION_DIGEST_MISMATCH/
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
