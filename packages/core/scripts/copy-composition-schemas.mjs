import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultSource = path.resolve(
  here,
  '../../../schemas/experimental/composition'
);
const defaultTarget = path.resolve(here, '../dist/schemas/composition');

export function copyCompositionSchemas({
  source = defaultSource,
  target = defaultTarget,
} = {}) {
  const names = readdirSync(source, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.schema.json'))
    .map((entry) => entry.name)
    .sort();
  if (names.length === 0) {
    throw new Error(`No composition schemas found in ${source}.`);
  }
  mkdirSync(target, { recursive: true });
  const keep = new Set(names);
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      entry.name.endsWith('.schema.json') &&
      !keep.has(entry.name)
    ) {
      rmSync(path.join(target, entry.name), { force: true });
    }
  }
  for (const name of names) {
    copyFileSync(path.join(source, name), path.join(target, name));
  }
  return names;
}

function isMainEntry(argvPath, metaUrl) {
  if (!argvPath) return false;
  const left = path.resolve(argvPath);
  const right = fileURLToPath(metaUrl);
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

if (isMainEntry(process.argv[1], import.meta.url)) {
  const names = copyCompositionSchemas();
  console.log(
    `Copied ${names.length} composition schemas into dist/schemas/composition.`
  );
}
