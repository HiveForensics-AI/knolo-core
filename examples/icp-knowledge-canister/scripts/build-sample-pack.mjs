#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const exampleDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(exampleDir, '../..');
const cliPath = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const outPath = path.join(exampleDir, 'dist/knowledge.knolo');

if (!existsSync(cliPath)) {
  console.error(`knolo CLI not found at ${cliPath}`);
  process.exit(1);
}

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
console.log('[build-sample-pack] Building @knolo/core');
execFileSync(npmCmd, ['run', 'build', '--workspace', '@knolo/core'], {
  cwd: repoRoot,
  stdio: 'inherit',
});

console.log('[build-sample-pack] Building dist/knowledge.knolo');
execFileSync(process.execPath, [cliPath, 'build'], {
  cwd: exampleDir,
  stdio: 'inherit',
});

if (!existsSync(outPath) || !statSync(outPath).isFile() || statSync(outPath).size === 0) {
  console.error(`Expected non-empty pack output file at ${outPath}`);
  process.exit(1);
}

console.log('[build-sample-pack] OK');
