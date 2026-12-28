// End-to-end test for `knolo kar demo`. The command is the README-documented
// CLI path for the KAR V6 examples ("From a checkout you can also run
// `knolo kar demo`") and the usage text promises it "runs from a knolo-core
// checkout", but the only existing coverage is the argument-validation error
// in kar-subcommand-args.test.mjs — nothing ever ran the demo itself, so a
// change that broke the demo path (example loading, image build, CEG
// compile, evaluation, verification) would only surface when a user pasted
// the command out of the README.
//
// The test runs the real CLI from the repository root, asserts the exit
// code and the full verdict contract the kar-v6 example tabulates, and
// confirms the demo leaves the example trees it reads exactly as it found
// them. Offline only: no model, no network, no registry.
// Usage: node --test packages/cli/test/kar-demo.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const node = process.execPath;

async function collectFiles(root) {
  const files = new Map();
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        files.set(path.relative(root, full), await readFile(full));
      }
    }
  }
  await walk(root);
  return files;
}

test('knolo kar demo runs the checkout cases end to end', async () => {
  // The demo reads the committed kar-v6 example; snapshot it so the test can
  // prove the command does not rewrite the fixtures it presents.
  const exampleDir = path.join(repoRoot, 'examples/kar-v6');
  const before = await collectFiles(exampleDir);

  const run = spawnSync(node, [cli, 'kar', 'demo'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  assert.equal(
    run.status,
    0,
    `knolo kar demo must exit 0\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
  );

  const out = run.stdout;
  assert.match(
    out,
    /^contracts SATISFIED support\+opposition$/m,
    'contracts case must keep support and opposition selected'
  );
  assert.match(
    out,
    /^policy SATISFIED rule\+exception$/m,
    'policy case must keep the rule and its exception'
  );
  assert.match(
    out,
    /^operations SATISFIED close-valve$/m,
    'operations case must stay satisfied'
  );
  assert.match(
    out,
    /^operations UNSATISFIED_EVIDENCE_REQUIREMENTS missing-permit$/m,
    'gap case must stay unsatisfied on the missing permit'
  );
  assert.match(out, /^VERIFIED$/m, 'the demo must print its VERIFIED trailer');

  // A stray argument must still be rejected the way the usage text promises.
  const stray = spawnSync(node, [cli, 'kar', 'demo', 'stray'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.notEqual(stray.status, 0, 'knolo kar demo stray must exit non-zero');
  assert.match(
    `${stray.stdout}${stray.stderr}`,
    /Unexpected kar demo argument "stray"/,
    'the stray argument error must stay'
  );

  // The command must leave the example tree byte-identical.
  const after = await collectFiles(exampleDir);
  const differing = [];
  for (const [name, bytes] of after) {
    assert.ok(
      before.has(name),
      `knolo kar demo must not create files in the example: ${name}`
    );
    if (!before.get(name).equals(bytes)) {
      differing.push(name);
    }
  }
  assert.equal(
    differing.length,
    0,
    `the example tree must stay byte-identical after the demo (differing: ${differing.join(', ')})`
  );
});
