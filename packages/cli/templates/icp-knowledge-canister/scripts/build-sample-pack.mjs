#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(scriptDir, '..');
const outPath = path.join(projectDir, 'dist/knowledge.knolo');

export function resolveKnoloBin(rawBin, cwd = process.cwd()) {
  const trimmed = typeof rawBin === 'string' ? rawBin.trim() : '';
  if (!trimmed) {
    return 'knolo';
  }
  if (
    trimmed.includes('\0') ||
    /[\r\n]/.test(trimmed) ||
    trimmed.startsWith('-')
  ) {
    throw new Error('KNOLO_BIN must be a valid command or path.');
  }
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    return path.resolve(cwd, trimmed);
  }
  return trimmed;
}

export function verifyPackOutput(targetPath) {
  if (
    typeof targetPath !== 'string' ||
    !targetPath.trim() ||
    targetPath.includes('\0')
  ) {
    throw new Error('Expected non-empty pack file path.');
  }
  let stats;
  try {
    stats = lstatSync(targetPath);
  } catch {
    throw new Error(`Expected non-empty pack file at ${targetPath}`);
  }
  if (stats.isSymbolicLink()) {
    throw new Error(`Pack output at ${targetPath} must not be a symlink.`);
  }
  if (!stats.isFile() || stats.size === 0) {
    throw new Error(`Expected non-empty pack file at ${targetPath}`);
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write('Usage: node scripts/build-sample-pack.mjs\n');
    process.exit(0);
  }
  if (args.length > 0) {
    console.error('Usage: node scripts/build-sample-pack.mjs');
    process.exit(1);
  }

  const knoloBin = resolveKnoloBin(process.env.KNOLO_BIN, process.cwd());
  console.log('[build-sample-pack] Building dist/knowledge.knolo');
  execFileSync(
    knoloBin,
    ['icp', 'build-pack', './knowledge', '--out', './dist/knowledge.knolo'],
    {
      cwd: projectDir,
      stdio: 'inherit',
    }
  );

  try {
    verifyPackOutput(outPath);
  } catch (error) {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : 'Pack output verification failed.';
    console.error(message);
    process.exit(1);
  }

  console.log('[build-sample-pack] OK');
}
