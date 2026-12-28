// Offline smoke for the experimental KAR example. The demo is the README's
// first command (`node examples/kar/run.mjs`) and nothing in CI re-ran it, so
// a core change that broke the demo (renamed export, changed verdict literal,
// tamper code, root derivation) would only surface when a user copied the
// command out of the README and it failed in their checkout. The demo is also
// the shipped fixture generator: knowledge.knolo, knowledge.kar.json,
// plan.json, query.txt and result.json in this directory are its output, so a
// silent drift between the code and the committed artifacts would go unnoticed.
//
// The smoke runs the demo the way its README documents it — from the repo
// root, after building @knolo/core — in a throwaway sibling directory (same
// depth, so the relative ../../packages imports and the bare @knolo/core
// specifier both resolve). It asserts the printed contract (verdict, selected
// evidence rows, the three roots, the VERIFIED line) and that every file the
// demo regenerates is byte-identical to the committed one.
//
// Usage: node examples/kar/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

test('the KAR demo still satisfies the contract its README documents', async () => {
  // Sibling copy: run.mjs resolves its imports relative to its own location
  // and writes its artifacts beside itself, so the shipped files stay clean.
  const dir = path.join(
    repoRoot,
    'examples',
    `.kar-smoke-${process.pid}-${Date.now()}`
  );
  await mkdir(path.dirname(dir), { recursive: true });
  await cp(here, dir, { recursive: true });
  try {
    const before = await pinnedArtifacts(dir);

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
    assert.match(out, /^STATUS\nSATISFIED\n/m, 'verdict must be SATISFIED');
    assert.match(
      out,
      /^SUPPORT\nsha256-[a-f0-9]{64} {2}front-desk\/cancellation-policy {2}A guest may cancel a lodging reservation before the day of arrival\.$/m,
      'support row must cite the cancellation policy'
    );
    assert.match(
      out,
      /^OPPOSITION\nsha256-[a-f0-9]{64} {2}contracts\/enterprise-lodging {2}An enterprise customer may not cancel after the contract is signed\.$/m,
      'opposition row must cite the enterprise clause'
    );
    assert.match(
      out,
      /^KAR ROOT\nsha256-[a-f0-9]{64}$/m,
      'KAR root must be printed'
    );
    assert.match(
      out,
      /^V5 STATE ROOT\nsha256-[a-f0-9]{64}$/m,
      'V5 state root must be printed'
    );
    assert.match(
      out,
      /^KAR KNOWLEDGE ROOT\nsha256-[a-f0-9]{64}$/m,
      'KAR knowledge root must be printed'
    );
    assert.ok(out.trimEnd().endsWith('VERIFIED'), 'must end VERIFIED');

    // The committed artifacts are the demo's own output: regenerating them
    // in the copy must reproduce the shipped bytes exactly.
    const after = await pinnedArtifacts(dir);
    assert.deepEqual(
      Object.keys(after).sort(),
      [
        'knowledge.kar.json',
        'knowledge.knolo',
        'plan.json',
        'query.txt',
        'result.json',
      ],
      'the demo must write exactly its five documented artifacts'
    );
    for (const name of Object.keys(after)) {
      assert.ok(before[name], `shipped ${name} must exist`);
      assert.ok(
        before[name].equals(after[name]),
        `regenerated ${name} must be byte-identical to the committed file`
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

async function pinnedArtifacts(dir) {
  const names = (await readdir(dir)).filter((name) =>
    /^(?:knowledge\.(?:knolo|kar\.json)|plan\.json|query\.txt|result\.json)$/u.test(
      name
    )
  );
  const files = {};
  for (const name of names) {
    files[name] = await readFile(path.join(dir, name));
  }
  return files;
}
