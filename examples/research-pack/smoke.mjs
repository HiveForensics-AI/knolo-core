// Offline smoke for examples/research-pack/run.mjs. The demo packages two
// research packs through the real CLI (a plain one and one that cites the
// kar-v6 knowledge image together with a cortex trace), re-derives the
// composition record, checks the stored graph bytes, queries the cited pack,
// and runs `knolo verify` and `knolo research verify` on both outputs. Its own
// assertions throw on any mismatch, but nothing re-ran the script after a
// workspace build, so a CLI or core change that broke one of those steps would
// only surface when a user copied the command out of the README.
//
// The smoke runs the demo from the repository root, the way the README
// documents it, and pins the one line it prints: the stateRoot of the cited
// pack, which depends only on the committed sources, the kar-v6 contracts and
// the packaging code. It also checks the demo leaves no lock file behind in
// the example directory and writes nothing beside itself.
//
// Usage: node examples/research-pack/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

test('research-pack demo packages, cites, queries and verifies both packs', () => {
  const before = readdirSync(here).sort();
  const result = spawnSync(process.execPath, [path.join(here, 'run.mjs')], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 120000,
  });
  assert.equal(
    result.status,
    0,
    `run.mjs exited ${result.status}\n${result.stderr}`
  );
  assert.equal(result.stderr, '', `run.mjs wrote to stderr\n${result.stderr}`);
  // The demo prints exactly the cited pack's stateRoot. A change here means
  // the sources, the kar-v6 contracts, or the packaging code changed; update
  // the pin consciously together with the example.
  assert.equal(
    result.stdout,
    'sha256-b2c5fa4e646c7a36eca30f80f39c31af4f26b0dcc5cd60b4cbd8d5eb5e15c3e3\n',
    'run.mjs must print the cited pack stateRoot'
  );
  assert.equal(
    readdirSync(here).sort().join('\n'),
    before.join('\n'),
    'run.mjs must not write anything beside itself'
  );
});
