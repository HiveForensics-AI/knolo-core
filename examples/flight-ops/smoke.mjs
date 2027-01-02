// Offline smoke for the flight-ops example. `node examples/flight-ops/run.mjs`
// is the README's command: it parses the committed flight-events document,
// builds the V5 image, and checks the five evidence requirements the README
// tabulates (geofence and failsafe scans committed, the unbound failsafe gap,
// the arming checklist satisfied, and the same checklist unsatisfied once the
// mission chunk is removed). Nothing in CI re-ran that runner, so a core or
// CLI change that broke the parser, the image build or a verdict would only
// surface when a user copied the command out of the README — even though the
// runner is the only place the dataflash and rosbag2 fixture contracts are
// exercised together.
//
// The smoke runs the demo in a throwaway sibling copy (the runner reads its
// fixtures relative to its own location), asserts the printed state-root
// contract — including that the root still matches the expected.json lock the
// example ships — and deep-compares the tree so the demo cannot dirty the
// checkout or silently rewrite a fixture.
//
// Usage: node examples/flight-ops/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

test('the flight-ops demo still verifies its evidence requirements', async () => {
  const dir = path.join(
    repoRoot,
    'examples',
    `.flight-ops-smoke-${process.pid}-${Date.now()}`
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

    const lines = run.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    assert.equal(lines.length, 3, `unexpected output:\n${run.stdout}`);
    assert.match(
      lines[0],
      /^sha256-[a-f0-9]{64}$/,
      'first line must be the flight image state root'
    );
    assert.equal(lines[1], 'VERIFIED', 'the dossier must verify');
    assert.equal(
      lines[2],
      'Evidence requirements are not a safety or compliance determination.',
      'the disclaimer line must stay'
    );

    // The state root the runner prints is locked by the committed
    // expected.json — assert the two agree so a fixture or parser change
    // cannot drift past its own lock.
    const expected = JSON.parse(
      await readFile(path.join(dir, 'expected.json'), 'utf8')
    );
    assert.equal(
      lines[0],
      expected.flightStateRoot,
      'printed state root must match the expected.json lock'
    );

    // No fixture may change and nothing new may appear in the tree.
    const after = await collectFiles(dir);
    for (const [name, bytes] of after) {
      assert.ok(
        before.has(name),
        `run.mjs must not create files outside the example: ${name}`
      );
      assert.ok(
        before.get(name).equals(bytes),
        `fixture ${name} must stay byte-identical after the run`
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
