import { readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const USAGE = 'Usage: node scripts/run-node-tests.mjs [dir]';
const args = process.argv.slice(2);
if (
  args.length > 1 ||
  (args.length === 1 && (!args[0] || args[0].startsWith('-')))
) {
  console.error(USAGE);
  process.exit(1);
}

const dir = args[0] ?? 'test';
let entries;
try {
  entries = readdirSync(dir, { withFileTypes: true });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

function isTestFile(entry) {
  if (!entry.name.endsWith('.test.mjs')) return false;
  if (entry.isFile()) return true;
  if (entry.isSymbolicLink()) {
    try {
      return statSync(path.join(dir, entry.name)).isFile();
    } catch {
      return false;
    }
  }
  return false;
}

const files = entries
  .filter(isTestFile)
  .map((entry) => entry.name)
  .sort()
  .map((name) => path.join(dir, name));
if (files.length === 0) {
  console.error(`No *.test.mjs files in ${dir}`);
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
