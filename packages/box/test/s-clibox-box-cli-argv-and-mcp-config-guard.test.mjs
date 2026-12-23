import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { main } from '../dist/cli.js';

async function runWithStderr(argv, env = {}, home = tmpdir()) {
  const errors = [];
  const orig = console.error;
  console.error = (...parts) => errors.push(parts.join(' '));
  try {
    const code = await main(argv, env, home);
    return { code, stderr: errors.join('\n') };
  } finally {
    console.error = orig;
  }
}

test('knolo-box main rejects non-array, sparse, NUL-byte, and blank flag argv', async () => {
  const nonArr = await runWithStderr(null);
  assert.equal(nonArr.code, 1);
  assert.match(nonArr.stderr, /array of strings/);

  const sparse = ['status', '--config', 'a.json'];
  delete sparse[1];
  const sparseRes = await runWithStderr(sparse);
  assert.equal(sparseRes.code, 1);
  assert.match(sparseRes.stderr, /must not be sparse/);

  const nulRes = await runWithStderr(['status', '--config', 'a\0b.json']);
  assert.equal(nulRes.code, 1);
  assert.match(nulRes.stderr, /NUL-free strings/);

  const blankRes = await runWithStderr(['init', '--config', '   ']);
  assert.equal(blankRes.code, 1);
  assert.match(blankRes.stderr, /--config needs a path/);

  const { proxy: revokedArgv, revoke } = Proxy.revocable(['status'], {});
  revoke();
  const revokedRes = await runWithStderr(revokedArgv);
  assert.equal(revokedRes.code, 1);
  assert.match(
    revokedRes.stderr,
    /BOX_CONFIG: CLI arguments must be an array of strings/
  );
});

test('knolo-box watch rejects unsafe integer --debounce and mcp rejects directory knolo-mcp.json', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-cli-guard-'));
  try {
    const cfgPath = path.join(dir, 'box.json');
    const outDir = path.join(dir, 'out');
    writeFileSync(
      cfgPath,
      JSON.stringify({
        output: outDir,
        grokHome: path.join(dir, 'grok'),
        agents: ['box'],
        scopes: {
          files: { roots: [] },
          skills: { roots: [] },
          memory: { roots: [] },
          transcripts: { roots: [] },
        },
      }),
      'utf8'
    );

    const overflow = await runWithStderr([
      'watch',
      '--config',
      cfgPath,
      '--debounce',
      '999999999999999999999999',
    ]);
    assert.equal(overflow.code, 1);
    assert.match(overflow.stderr, /whole number of milliseconds/);

    const mcpRes = await runWithStderr(['mcp', '--config', cfgPath]);
    assert.equal(mcpRes.code, 1);
    assert.match(mcpRes.stderr, /No images were built/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
