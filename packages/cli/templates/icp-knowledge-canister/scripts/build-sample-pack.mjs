#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(scriptDir, '..');
const knoloBin = process.env.KNOLO_BIN || 'knolo';
const outPath = path.join(projectDir, 'dist/knowledge.knolo');

console.log('[build-sample-pack] Building dist/knowledge.knolo');
const result = spawnSync(
  knoloBin,
  ['icp', 'build-pack', './knowledge', '--out', './dist/knowledge.knolo'],
  {
    cwd: projectDir,
    stdio: 'inherit',
  }
);
if (result.error) {
  console.error(`[build-sample-pack] Failed to run ${knoloBin}: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!existsSync(outPath) || !statSync(outPath).isFile() || statSync(outPath).size === 0) {
  console.error(`Expected non-empty regular pack output at ${outPath}`);
  process.exit(1);
}

console.log('[build-sample-pack] OK');
