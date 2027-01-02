#!/usr/bin/env node
// Run every example pack's verification script in a stable order and fail when
// any of them fails. A pack is an examples/<name>/ directory that ships both a
// verify.mjs and a verification/ directory holding its pinned image and sample
// receipts; a script that needs arguments (examples/receipt-bundle/verify.mjs
// takes <bundle.json> <image>) is a tool, not a pack verifier, and is skipped.
// The EU AI Act pack has its own CI step, but the Solana Token-2022 pack's
// verify.mjs was run by nothing, so a core or CLI change that broke its pinned
// image or receipts would only surface when a user copied the command out of
// its README. Running the scripts from one place means a new pack only has to
// drop a verify.mjs in place.
//
// Usage: node scripts/verify-example-packs.mjs [--list] [<examples-dir>]
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function discoverVerifyScripts(examplesDir) {
  const entries = readdirSync(examplesDir, { withFileTypes: true });
  const names = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
  const isDirectory = (p) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  const isFile = (p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  };
  return names.filter((name) => {
    const dir = path.join(examplesDir, name);
    return isFile(path.join(dir, 'verify.mjs')) && isDirectory(path.join(dir, 'verification'));
  });
}

export function runVerifyScripts(examplesDir, { spawn = spawnSync } = {}) {
  const results = [];
  for (const name of discoverVerifyScripts(examplesDir)) {
    const script = path.join(examplesDir, name, 'verify.mjs');
    const result = spawn(process.execPath, [script], { stdio: 'inherit' });
    results.push({ name, ok: result.status === 0 });
  }
  return results;
}

const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const positional = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const examplesDir = path.resolve(
    positional[0] ??
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples')
  );
  if (process.argv.includes('--list')) {
    console.log(discoverVerifyScripts(examplesDir).join('\n'));
    process.exit(0);
  }
  const results = runVerifyScripts(examplesDir);
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'} ${result.name}`);
  }
  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    console.error(
      `${failed.length} example pack verification script(s) failed: ${failed
        .map((result) => result.name)
        .join(', ')}`
    );
    process.exit(1);
  }
  console.log(`Verified ${results.length} example pack(s).`);
}
