import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_SOURCE_BYTES = 64 * 1024 * 1024;
const sourcePath =
  process.argv[2] ?? '/tmp/knolo-clinc-oos/data/data_full.json';
const outputPath = process.argv[3] ?? '/tmp/knolo-clinc-oos-500.json';
if (sourcePath.includes('\0') || outputPath.includes('\0'))
  throw new Error('Source and output paths must not contain NUL bytes.');
const sourceStat = await fs.stat(sourcePath);
if (!sourceStat.isFile())
  throw new Error(`CLINC OOS source is not a regular file: ${sourcePath}`);
if (sourceStat.size > MAX_SOURCE_BYTES)
  throw new Error(`CLINC OOS source exceeds 64 MiB limit: ${sourcePath}`);
const source = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
if (!source || typeof source !== 'object' || Array.isArray(source))
  throw new Error('CLINC OOS source JSON must be an object.');
const rawTest = Array.isArray(source.test) ? source.test : [];
const byIntent = new Map();
for (const entry of rawTest) {
  if (!Array.isArray(entry)) continue;
  const [text, intent] = entry;
  if (
    typeof text !== 'string' ||
    typeof intent !== 'string' ||
    !text.trim() ||
    !intent.trim()
  )
    continue;
  const bucket = byIntent.get(intent) ?? [];
  bucket.push(text.trim());
  byIntent.set(intent, bucket);
}
const intents = [...byIntent.keys()].sort();
if (intents.length !== 150)
  throw new Error(
    `Expected 150 CLINC in-scope intents; found ${intents.length}.`
  );
const selected = [];
for (const intent of intents) {
  const examples = byIntent.get(intent);
  if (!examples || examples.length < 3)
    throw new Error(
      `CLINC intent ${intent} has fewer than three test examples.`
    );
  for (const text of examples.slice(0, 3)) selected.push({ text, intent });
}
const oos = (Array.isArray(source.oos_test) ? source.oos_test : [])
  .filter(
    (entry) =>
      Array.isArray(entry) &&
      typeof entry[0] === 'string' &&
      typeof entry[1] === 'string'
  )
  .map(([text, intent]) => ({ text: text.trim(), intent }))
  .filter(({ text, intent }) => text && intent === 'oos')
  .slice(0, 50);
if (oos.length !== 50)
  throw new Error(
    `Expected at least 50 CLINC OOS test examples; found ${oos.length}.`
  );
selected.push(...oos);

const tasks = selected.map(({ text, intent }, index) => ({
  id: `clinc150-${String(index + 1).padStart(3, '0')}`,
  family: intent,
  query: text,
  expectedIntent: intent,
}));
const dataset = {
  schema: 'knolo.reflex.benchmark-dataset/v1',
  kind: 'public-seed',
  taskType: 'intent-classification',
  description:
    'Stratified 500-example CLINC OOS test subset with 450 in-scope and 50 out-of-scope examples; public seed for structural evaluation only.',
  source: {
    name: 'CLINC OOS',
    publisher: 'CLINC',
    repository: 'https://github.com/clinc/oos-eval',
    license: 'CC BY 3.0',
    split: 'test',
  },
  tasks,
};
await writeFileAtomicallyNoSymlink(
  outputPath,
  `${JSON.stringify(dataset, null, 2)}\n`
);
console.log(`Converted ${tasks.length} CLINC OOS examples to ${outputPath}`);

async function assertNotSymlinkOrNonRegular(resolvedPath) {
  let stats;
  try {
    stats = await fs.lstat(resolvedPath);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
  if (stats.isSymbolicLink()) {
    throw new Error(`Refusing to write through symbolic link: ${resolvedPath}`);
  }
  if (!stats.isFile()) {
    throw new Error(
      `Refusing to overwrite non-regular file at output path: ${resolvedPath}`
    );
  }
}

async function writeFileAtomicallyNoSymlink(outputPath, content) {
  if (
    typeof outputPath !== 'string' ||
    !outputPath.trim() ||
    outputPath.includes('\0')
  ) {
    throw new TypeError(
      'outputPath must be a non-empty string without NUL bytes.'
    );
  }
  const resolved = path.resolve(outputPath);
  await assertNotSymlinkOrNonRegular(resolved);

  const parentDir = path.dirname(resolved);
  const baseName = path.basename(resolved);
  const tempPath = path.join(
    parentDir,
    `.${baseName}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`
  );

  try {
    await fs.writeFile(tempPath, content, { encoding: 'utf8', flag: 'wx' });
    await assertNotSymlinkOrNonRegular(resolved);
    await fs.rename(tempPath, resolved);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}
