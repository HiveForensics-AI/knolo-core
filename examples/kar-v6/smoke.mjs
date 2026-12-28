// Offline smoke for the KAR V6 example. `node examples/kar-v6/run.mjs` is the
// README's command and drives all four hand-authored cases (contracts support
// and opposition, policy rule plus exception, the satisfied operations case and
// the gap case whose evidence requirements stay unmet), yet nothing in CI
// re-ran it. The example also ships the artifacts those cases regenerate
// (knowledge.knolo, knowledge.ceg.yaml, knowledge.kar.json, plan.json,
// query.txt and the evidence dossiers), so a core change that altered a
// verdict, a root or the CEG compiler would only surface when a user copied
// the command out of the README.
//
// The smoke runs the demo in a throwaway sibling copy of the whole example
// tree (same depth, so the relative ../../packages imports resolve), asserts
// the four verdict lines and the VERIFIED trailer, and deep-compares every
// regenerated file against the committed bytes.
//
// Usage: node examples/kar-v6/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

test('the KAR V6 demo cases still match the README contract', async () => {
  const dir = path.join(
    repoRoot,
    'examples',
    `.kar-v6-smoke-${process.pid}-${Date.now()}`
  );
  await mkdir(path.dirname(dir), { recursive: true });
  await cp(here, dir, { recursive: true });
  try {
    const before = await collectFiles(dir);

    const run = spawnSync(node, [path.join(dir, 'run.mjs')], {
      cwd: repoRoot,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
    assert.equal(
      run.status,
      0,
      `run.mjs must exit 0\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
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
    assert.ok(out.trimEnd().endsWith('VERIFIED'), 'must end VERIFIED');

    // Every file the demo regenerates must reproduce the committed bytes.
    const after = await collectFiles(dir);
    const regenerated = [];
    for (const [name, bytes] of after) {
      assert.ok(
        before.has(name),
        `run.mjs must not create files outside the example: ${name}`
      );
      if (!before.get(name).equals(bytes)) {
        regenerated.push(name);
      }
    }
    assert.equal(
      regenerated.length,
      0,
      `regenerated artifacts must be byte-identical to the committed ones (differing: ${regenerated.join(', ')})`
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

async function collectFiles(root) {
  const files = new Map();
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(root, full);
        files.set(rel, await readFile(full));
      }
    }
  }
  await walk(root);
  return files;
}
