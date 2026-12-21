import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { sha256 } from './assess.mjs';

async function snapshot() {
  const root = new URL('./verification/', import.meta.url);
  const entries = (await readdir(root)).sort();
  return Promise.all(
    entries.map(async (file) => [
      file,
      sha256(await readFile(new URL(file, root))),
    ])
  );
}

test(
  'rebuilds, queries MCP and verifies committed receipts without rewriting artifacts',
  { timeout: 240_000 },
  async () => {
    const before = await snapshot();
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL('./run.mjs', import.meta.url))],
      {
        encoding: 'utf8',
        timeout: 230_000,
        maxBuffer: 1024 * 1024,
      }
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const output = JSON.parse(result.stdout);
    assert.equal(output.ok, true);
    assert.equal(output.reproducibleBuild, true);
    assert.equal(output.mcpQueries, 5);
    assert.equal(output.replayedReceipts, 5);
    assert.equal(output.negativeReceiptControls, 2);
    assert.deepEqual(await snapshot(), before);
  }
);
