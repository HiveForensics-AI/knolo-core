import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultSource = path.resolve(here, '../../../schemas/experimental/kar');
const defaultTarget = path.resolve(here, '../dist/schemas/kar');

function validateDirPath(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) {
    throw new Error(`Invalid ${label} path.`);
  }
  return value;
}

export function copyKarSchemas({
  source = defaultSource,
  target = defaultTarget,
} = {}) {
  const srcDir = validateDirPath(source, 'source');
  const dstDir = validateDirPath(target, 'target');
  const names = readdirSync(srcDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.schema.json'))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) {
    throw new Error(`No KAR schemas found in ${srcDir}.`);
  }
  mkdirSync(dstDir, { recursive: true });
  const keep = new Set(names);
  for (const entry of readdirSync(dstDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      entry.name.endsWith('.schema.json') &&
      !keep.has(entry.name)
    ) {
      rmSync(path.join(dstDir, entry.name), { force: true });
    }
  }
  for (const name of names) {
    copyFileSync(path.join(srcDir, name), path.join(dstDir, name));
  }
  return names;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.slice(2).length > 0) {
    throw new Error('Usage: node packages/core/scripts/copy-kar-schemas.mjs');
  }
  const names = copyKarSchemas();
  console.log(`Copied ${names.length} KAR schemas into dist/schemas/kar.`);
}
