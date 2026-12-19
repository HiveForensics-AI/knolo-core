import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const USAGE =
  'Usage: node scripts/generate-reflex-test-dataset.mjs [output.json]';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function buildSyntheticReflexTasks(sourceTasks, count = 500) {
  if (!Array.isArray(sourceTasks) || sourceTasks.length === 0) {
    throw new Error('Source fixture must contain a non-empty array of tasks.');
  }
  for (let i = 0; i < sourceTasks.length; i += 1) {
    if (
      !(i in sourceTasks) ||
      !isPlainObject(sourceTasks[i]) ||
      typeof sourceTasks[i].query !== 'string'
    ) {
      throw new Error(
        `Source fixture task at index ${i} must be an object with a string query.`
      );
    }
  }
  return Array.from({ length: count }, (_, index) => {
    const source = sourceTasks[index % sourceTasks.length];
    const sequence = String(index + 1).padStart(3, '0');
    return {
      ...source,
      id: `synthetic-${sequence}`,
      query: `${source.query} [synthetic case ${sequence}]`,
    };
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (
    args.length > 1 ||
    (args.length === 1 && (!args[0] || args[0].startsWith('-')))
  ) {
    throw new Error(USAGE);
  }
  const outputPath = args[0] ?? './tasks-500.json';
  const sourcePath = new URL(
    '../packages/reflex/fixtures/tasks-expanded.json',
    import.meta.url
  );
  const sourceTasks = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
  const tasks = buildSyntheticReflexTasks(sourceTasks, 500);
  const dataset = {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'synthetic-test',
    description:
      'Generated pipeline fixture from tasks-expanded.json; not production evidence.',
    source: 'packages/reflex/fixtures/tasks-expanded.json',
    tasks,
  };
  await fs.writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`);
  console.log(
    `Generated ${tasks.length} synthetic benchmark tasks at ${outputPath}`
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
