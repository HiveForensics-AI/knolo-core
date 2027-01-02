import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, '../../../schemas/experimental/composition');
const target = path.resolve(here, '../dist/schemas/composition');
mkdirSync(target, { recursive: true });
const names = readdirSync(source)
  .filter((name) => name.endsWith('.schema.json'))
  .sort();
if (names.length === 0) {
  throw new Error(`No composition schema files found in ${source}`);
}
for (const name of names) {
  const srcFile = path.join(source, name);
  JSON.parse(readFileSync(srcFile, 'utf8'));
  copyFileSync(srcFile, path.join(target, name));
}
console.log(`Copied ${names.length} composition schemas into dist/schemas/composition.`);
