import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// mcp-use reads this setting when loaded.
process.env.MCP_USE_ANONYMIZED_TELEMETRY = 'false';
const { searchDesks } = await import('./desks.mjs');

const root = fileURLToPath(new URL('../..', import.meta.url));

function run(script, ...args) {
  return execFileSync(process.execPath, [path.join(root, script), ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 15_000,
  }).trim();
}

function receipt(...args) {
  return JSON.parse(run('packages/cli/bin/knolo.mjs', 'receipt', ...args));
}

test(
  'replay each desk’s receipt after both MCP servers close',
  { timeout: 60_000 },
  async (t) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'knolo desks '));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const desks = new Map();
    for (const name of ['east', 'west']) {
      const config = run(
        'examples/google_adk_python/prepare-fixture.mjs',
        path.join(dir, name)
      );
      desks.set(name, config);
    }
    const results = await searchDesks(desks, 'enterprise refunds');
    assert.deepEqual(
      results.map(({ desk }) => desk),
      ['east', 'west']
    );
    const [east, west] = results;
    // Both desks serve the same object. Only the originating desk has the audit record.
    assert.equal(east.hit.imageId, west.hit.imageId);
    assert.equal(east.hit.stateRoot, west.hit.stateRoot);
    assert.equal(east.hit.objectId, west.hit.objectId);
    assert.notEqual(east.hit.receiptId, west.hit.receiptId);

    for (const { desk, hit } of [east, west]) {
      const config = desks.get(desk);
      const file = path.join(dir, desk + '.json');
      const args = [
        'export',
        hit.receiptId,
        '--redact',
        '--out',
        file,
        '--config',
      ];
      const other = desks.get(desk === 'east' ? 'west' : 'east');
      assert.throws(() => receipt(...args, other), /Receipt was not found/);
      assert.equal(existsSync(file), false);
      assert.equal(receipt(...args, config).redactedCaller, true);
      const { mounts } = JSON.parse(await readFile(config, 'utf8'));
      const pack = mounts[0].path;
      const verified = receipt('verify', file, '--pack', pack);
      assert.equal(verified.receiptId, hit.receiptId);
      assert.equal(verified.stateRoot, hit.stateRoot);
      assert.equal(verified.integrity, 'record-and-replay');
      assert.equal(verified.decision, 'allow');
      const cited = receipt('cite', file, '--pack', pack);
      assert.equal(cited.pack.byteSha256, mounts[0].sha256);
      assert.equal(cited.pack.stateRoot, hit.stateRoot);
      assert.match(hit.excerpt, /within 30 days/);
      t.diagnostic(
        `${desk}: ${verified.integrity}, ${verified.decision}, ${hit.excerpt}`
      );
    }
    await assert.rejects(
      searchDesks(desks, 'refunds marsupials'),
      /east: no full match/
    );
  }
);
