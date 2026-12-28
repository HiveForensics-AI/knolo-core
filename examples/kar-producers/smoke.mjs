// Offline smoke for the semantic producer examples. The README documents
// `node examples/kar-producers/contracts/run.mjs` and
// `node examples/kar-producers/mixed/run.mjs` as the flow that turns raw
// notes into CEG Source with a Domain Pack, compiles that source with the
// frozen CEG compiler and evaluates it with frozen KAR. Both runners are
// also the generators of the committed artifacts beside them (knowledge
// images, sidecars, plans, results, proposals and generated CEG), yet
// nothing in CI re-ran either one, so a compiler or CLI change that broke a
// producer — or made it drift from its committed output — would only
// surface when a user copied the command out of the README.
//
// The smoke runs both producers in a throwaway sibling copy of the example
// tree, asserts the printed contract (SATISFIED verdict, the F_S F_O F_Q
// frontier line, the VERIFIED trailer, the printed root) and deep-compares
// every regenerated file against the committed bytes.
//
// Usage: node examples/kar-producers/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

test('the semantic producer demos still produce their committed artifacts', async () => {
  const dir = path.join(
    repoRoot,
    'examples',
    `.kar-producers-smoke-${process.pid}-${Date.now()}`
  );
  await mkdir(path.dirname(dir), { recursive: true });
  await cp(here, dir, { recursive: true });
  try {
    for (const caseName of ['contracts', 'mixed']) {
      const caseDir = path.join(dir, caseName);
      const before = await collectFiles(caseDir);

      const run = spawnSync(node, [path.join(caseDir, 'run.mjs')], {
        cwd: repoRoot,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      });
      assert.equal(
        run.status,
        0,
        `${caseName}/run.mjs must exit 0\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`
      );

      const out = run.stdout;
      assert.match(
        out,
        /^SATISFIED$/m,
        `${caseName}: the proposition must stay SATISFIED`
      );
      assert.match(
        out,
        /^F_S F_O F_Q$/m,
        `${caseName}: the frontier line must keep all three frontiers`
      );
      assert.match(out, /^VERIFIED$/m, `${caseName}: the dossier must verify`);
      // The two runners close differently: contracts prints the state root
      // it built, mixed lists the domains it drew from.
      if (caseName === 'contracts') {
        assert.match(
          out,
          /^sha256-[a-f0-9]{64}$/m,
          'contracts: the state root must be printed'
        );
      } else {
        assert.match(
          out,
          /^rules ontology manual$/m,
          'mixed: the domain summary line must be printed'
        );
      }

      // Every file the producer regenerates must reproduce the committed
      // bytes, and nothing new may appear in the tree.
      const after = await collectFiles(caseDir);
      const differing = [];
      for (const [name, bytes] of after) {
        assert.ok(
          before.has(name),
          `${caseName}/run.mjs must not create unexpected files: ${name}`
        );
        if (!before.get(name).equals(bytes)) {
          differing.push(name);
        }
      }
      assert.equal(
        differing.length,
        0,
        `${caseName}: regenerated artifacts must be byte-identical to the committed ones (differing: ${differing.join(', ')})`
      );
    }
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
        files.set(path.relative(root, full), await readFile(full));
      }
    }
  }
  await walk(root);
  return files;
}
