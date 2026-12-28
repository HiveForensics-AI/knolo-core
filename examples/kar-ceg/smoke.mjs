// Offline smoke test for examples/kar-ceg.
// The three CEG authoring workflows (manual, claim-import, json-import) and
// their run-all.mjs driver had no test coverage: nothing re-ran them after a
// workspace build, so a core change that broke one (a renamed experimental
// export, a changed verdict literal, a sidecar serialization change) would
// only surface when a user copied the command out of the README and it failed
// in their checkout. The workflows also ship the very artifacts they write
// (knowledge.knolo, knowledge.kar.json, knowledge.kar.build.json, plan.json,
// result.json), and nothing checked those pinned copies against the code that
// regenerates them.
//
// The smoke runs each workflow the way its README documents it — from the
// repository root, after building @knolo/core — in a throwaway sibling copy
// of the kar-ceg tree, so the artifacts the runners write beside themselves
// never touch the working tree. It asserts the promised output contract
// (SATISFIED + VERIFIED, the IMPORTED related line for the claim import) and
// that every pinned artifact a workflow regenerates stays byte-identical to
// the shipped copy, so the committed files can never silently drift from the
// code that produces them. run-all.mjs is checked the same way: it must run
// all three workflows and propagate a failure from any one of them.
// Usage: node examples/kar-ceg/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

const WORKFLOWS = [
  { name: 'manual', expected: [/^SATISFIED$/mu, /^VERIFIED$/mu] },
  {
    name: 'claim-import',
    expected: [/^IMPORTED related$/mu, /^SATISFIED$/mu, /^VERIFIED$/mu],
  },
  { name: 'json-import', expected: [/^SATISFIED$/mu, /^VERIFIED$/mu] },
];

// The runners write into their own directory, resolved from import.meta.url,
// and import packages/core/dist via a relative ../../../ path. So the smoke
// runs them from a throwaway sibling copy of the kar-ceg tree inside
// examples/ — same depth, same resolution — keeping the working tree clean.
async function freshCopy() {
  const tree = path.join(
    repoRoot,
    'examples',
    `.kar-ceg-smoke-${process.pid}-${Date.now()}`
  );
  await cp(here, tree, { recursive: true });
  return tree;
}

function run(scriptPath) {
  return spawnSync(node, [scriptPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 120000,
  });
}

function assertOutput(actual, expected, label) {
  for (const entry of expected) {
    assert.ok(
      entry.test(actual),
      `${label} output must match ${entry}\n--- got ---\n${actual}`
    );
  }
}

const PINNED =
  /^(?:knowledge\.knolo|knowledge\.kar\.json|knowledge\.kar\.build\.json|plan\.json|result\.json)$/u;

async function pinnedArtifacts(dir) {
  const files = {};
  for (const name of await readdir(dir)) {
    if (PINNED.test(name)) files[name] = await readFile(path.join(dir, name));
  }
  return files;
}

test('each kar-ceg workflow satisfies, verifies, and reproduces its pinned artifacts', async () => {
  const tree = await freshCopy();
  try {
    for (const workflow of WORKFLOWS) {
      const dir = path.join(tree, workflow.name);
      const before = await pinnedArtifacts(dir);
      assert.ok(
        Object.keys(before).length >= 5,
        `${workflow.name} must ship its pinned artifacts`
      );
      const result = run(path.join(dir, 'run.mjs'));
      assert.equal(
        result.status,
        0,
        `${workflow.name} run.mjs exited ${result.status}\n${result.stderr}`
      );
      assertOutput(result.stdout, workflow.expected, workflow.name);
      const after = await pinnedArtifacts(dir);
      for (const [name, bytes] of Object.entries(before)) {
        assert.ok(
          Object.hasOwn(after, name),
          `${workflow.name} run.mjs must write ${name}`
        );
        assert.ok(
          bytes.equals(after[name]),
          `${workflow.name}: regenerated ${name} differs from the shipped copy`
        );
      }
    }
  } finally {
    await rm(tree, { recursive: true, force: true });
  }
});

test('run-all.mjs runs the three workflows and propagates a failure', async () => {
  const tree = await freshCopy();
  try {
    const result = run(path.join(tree, 'run-all.mjs'));
    assert.equal(
      result.status,
      0,
      `run-all.mjs exited ${result.status}\n${result.stderr}`
    );
    // One SATISFIED/VERIFIED pair per workflow.
    assert.equal(result.stdout.match(/^SATISFIED$/gmu)?.length ?? 0, 3);
    assert.equal(result.stdout.match(/^VERIFIED$/gmu)?.length ?? 0, 3);

    // Break the manual workflow: its knowledge.ceg.yaml is a hand-authored
    // input the runner parses (unlike json-import, which regenerates its
    // yaml from ontology.json). run-all must fail instead of exiting 0.
    const broken = path.join(tree, 'manual', 'knowledge.ceg.yaml');
    const source = await readFile(broken, 'utf8');
    const { writeFile } = await import('node:fs/promises');
    await writeFile(
      broken,
      source.replace(/^format:.*$/mu, 'format: not-a-format')
    );
    const failed = run(path.join(tree, 'run-all.mjs'));
    assert.notEqual(
      failed.status,
      0,
      'run-all must propagate a workflow failure'
    );
  } finally {
    await rm(tree, { recursive: true, force: true });
  }
});
