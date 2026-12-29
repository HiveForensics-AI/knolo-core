import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

export async function writeFileAtomicallyNoSymlink(outputPath, content) {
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

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const outputPath = process.argv[2] ?? './tasks-500.json';
  const sourcePath = new URL(
    '../packages/reflex/fixtures/tasks-expanded.json',
    import.meta.url
  );
  const sourceTasks = JSON.parse(await fs.readFile(sourcePath, 'utf8'));
  const tasks = Array.from({ length: 500 }, (_, index) => {
    const source = sourceTasks[index % sourceTasks.length];
    const sequence = String(index + 1).padStart(3, '0');
    return {
      ...source,
      id: `synthetic-${sequence}`,
      query: `${source.query} [synthetic case ${sequence}]`,
    };
  });
  const dataset = {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'synthetic-test',
    description:
      'Generated pipeline fixture from tasks-expanded.json; not production evidence.',
    source: 'packages/reflex/fixtures/tasks-expanded.json',
    tasks,
  };
  await writeFileAtomicallyNoSymlink(
    outputPath,
    `${JSON.stringify(dataset, null, 2)}\n`
  );
  console.log(
    `Generated ${tasks.length} synthetic benchmark tasks at ${outputPath}`
  );
}
