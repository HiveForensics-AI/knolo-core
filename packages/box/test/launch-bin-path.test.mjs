import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mcpBinPath } from '../dist/launch.js';

test('mcpBinPath resolves relative start paths, skips directory decoys, and traverses deeper than 8 levels', async (t) => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'knolo-launch-bin-'))
  );
  t.after(() => rm(root, { recursive: true, force: true }));

  const realBin = path.join(
    root,
    'node_modules',
    '@knolo',
    'mcp',
    'bin',
    'knolo-mcp.mjs'
  );
  await mkdir(path.dirname(realBin), { recursive: true });
  await writeFile(realBin, '#!/usr/bin/env node\n');

  // 1. Directory decoy named knolo-mcp.mjs at a deeper level must be skipped.
  const nested = path.join(
    root,
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
    'g',
    'h',
    'i',
    'j'
  );
  const decoyDir = path.join(
    nested,
    'node_modules',
    '@knolo',
    'mcp',
    'bin',
    'knolo-mcp.mjs'
  );
  await mkdir(decoyDir, { recursive: true });

  // 2. Depth > 8 (10 directories deep) must still find the real binary file.
  assert.equal(mcpBinPath(nested), realBin);

  // 3. Relative start path must resolve against cwd and walk upward instead of stopping at depth 0.
  const prevCwd = process.cwd();
  process.chdir(nested);
  try {
    assert.equal(mcpBinPath('.'), realBin);
  } finally {
    process.chdir(prevCwd);
  }
});

test('@knolo/box test script builds @knolo/mcp before running node --test', async () => {
  const pkgPath = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
  const script = pkg.scripts?.test ?? '';
  const buildMcp = script.indexOf('npm run build --workspace @knolo/mcp');
  const nodeTest = script.indexOf('node --test');
  assert.ok(buildMcp >= 0, 'test script must build @knolo/mcp');
  assert.ok(nodeTest > buildMcp, '@knolo/mcp must build before node --test');
});
