// Offline smoke for the four run.mjs demo examples: composition-v1,
// cortex-v1, kite-policy and kar-coverage. Each demo is a plain script with
// no test coverage: nothing re-ran them after a workspace build, so a core
// change that broke any demo (renamed export, changed verdict literal,
// tamper code, certificate root derivation) would only surface when a user
// copied the command out of the README and it failed in their checkout.
//
// The smoke runs each demo the way its README documents it — from the repo
// root, after building @knolo/core — in a temporary copy of the example
// directory so the artifacts the demos write (host.knolo, statute.knolo,
// members.json, knowledge.knolo, ...) never touch the working tree. It then
// asserts the output contract each README promises: the exact verdicts,
// disposition lines and tamper codes, and that the pinned artifacts the demo
// copies beside itself are byte-identical to the ones the repository ships
// (so the shipped files can never silently drift from the code that
// regenerates them).
//
// Usage: node examples/demo-smoke/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

function assertOutput(actual, expected, label) {
  for (const entry of expected) {
    const ok =
      entry instanceof RegExp ? entry.test(actual) : actual.includes(entry);
    assert.ok(
      ok,
      `${label} output must match ${String(entry)}\n--- got ---\n${actual}`
    );
  }
}

async function pinnedArtifacts(dir) {
  const names = (await readdir(dir)).filter((name) =>
    /\.(?:knolo|kar\.json|json|yaml)$/u.test(name)
  );
  const files = {};
  for (const name of names) {
    files[name] = await readFile(path.join(dir, name));
  }
  return files;
}

async function runDemo(example, expectedLines, pinnedNames, label) {
  // run.mjs resolves its imports from its own location (both the relative
  // ../../packages/... imports and the bare @knolo/core specifier) and
  // writes its artifacts beside itself. So the smoke runs each demo from a
  // throwaway sibling directory inside examples/ — same depth, same
  // node_modules resolution — instead of dirtying the shipped files.
  const dir = path.join(
    repoRoot,
    'examples',
    `.demo-smoke-${example}-${process.pid}-${Date.now()}`
  );
  try {
    await cp(path.join(repoRoot, 'examples', example), dir, {
      recursive: true,
    });
    const before = await pinnedArtifacts(dir);
    const result = spawnSync(node, [path.join(dir, 'run.mjs')], {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 120000,
    });
    assert.equal(
      result.status,
      0,
      `${label} run.mjs exited ${result.status}\n${result.stderr}`
    );
    assertOutput(result.stdout, expectedLines, label);
    const after = await pinnedArtifacts(dir);
    for (const name of pinnedNames) {
      assert.ok(
        Object.hasOwn(before, name),
        `${label} must ship ${name} so the smoke can compare it`
      );
      assert.ok(
        Object.hasOwn(after, name),
        `${label} run.mjs must write ${name}`
      );
      assert.ok(
        before[name].equals(after[name]),
        `${label}: regenerated ${name} differs from the shipped copy`
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('composition-v1 demo verifies, rejects a tampered member, and keeps karRoot', async () => {
  await runDemo(
    'composition-v1',
    ['VERIFIED', 'COMPOSITION_DIGEST_MISMATCH', 'demo only; not certified law'],
    ['members.json', 'statute.kar.json'],
    'composition-v1'
  );
});

test('cortex-v1 demo answers, abstains without a model, and rejects a tampered trace', async () => {
  await runDemo(
    'cortex-v1',
    [
      'cortex-v1 example ok',
      '"status": "ANSWERED"',
      '"status": "INSUFFICIENT_EVIDENCE"',
      '"code": "CORTEX_ROOT_MISMATCH"',
    ],
    [],
    'cortex-v1'
  );
});

test('kite-policy demo reports UNDERDETERMINED with an invariance root', async () => {
  await runDemo(
    'kite-policy',
    [/^UNDERDETERMINED sha256-[0-9a-f]{64}$/mu],
    ['contract.json', 'rules.json', 'completeness.json'],
    'kite-policy'
  );
});

test('kar-coverage demo reports one met and one gap disposition', async () => {
  await runDemo(
    'kar-coverage',
    [
      /^met met Evidence requirements satisfied$/mu,
      /^gap gap Evidence requirements not satisfied$/mu,
    ],
    [
      'knowledge.knolo',
      'knowledge.kar.json',
      'met.json',
      'gap.json',
      'source.ceg.yaml',
    ],
    'kar-coverage'
  );
});
