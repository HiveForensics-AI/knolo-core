// Offline smoke test for examples/node-cli-rag.
// The example is the README's minimal CLI retrieval flow (npm install →
// npm run build-pack → npm run query). Nothing re-ran that flow after a CLI
// change, so a regression in knolo build, query, verify, inspect or explain
// would only surface when a user copied the commands out of the README and
// they failed in the user's checkout. This smoke runs the real CLI against
// the example's own config, docs and package.json scripts — inside a
// throwaway copy of the example directory, so the dist/ pack and receipt the
// commands write never touch the working tree — and asserts the documented
// output at every step, including the explain round-trip over a written
// receipt and the failing paths (missing pack, unsupported file type).
// Usage: node examples/node-cli-rag/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const bin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const node = process.execPath;

function run(cwd, args) {
  const result = spawnSync(node, [bin, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 120000,
  });
  return result;
}

test('the node-cli-rag README flow builds, queries, and explains offline', async () => {
  // The example's package.json points @knolo/cli at file:../../packages/cli,
  // so the flow must run from a copy at the same depth inside examples/.
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-node-cli-rag-'));
  const example = path.join(dir, 'examples', 'node-cli-rag');
  await cp(here, example, { recursive: true });
  try {
    // The config the example ships: one docs source, ./dist output, topK 3.
    const config = JSON.parse(
      await readFile(path.join(example, 'knolo.config.json'), 'utf8')
    );
    assert.equal(config.version, 1);
    assert.ok(
      Array.isArray(config.sources) &&
        config.sources.some((s) => s.name === 'docs' && s.path === './docs'),
      'the example must keep its docs source'
    );

    // knolo build — the npm run build-pack script.
    const build = run(example, ['build']);
    assert.equal(
      build.status,
      0,
      `build exited ${build.status}\n${build.stderr}`
    );
    assert.match(build.stdout, /✔ indexed 1 files/u);
    assert.match(build.stdout, /✔ wrote dist\/knowledge\.knolo/u);

    // knolo query — the npm run query script, with the receipt the README
    // flow can export.
    const query = run(example, [
      'query',
      'What is KnoLo?',
      '--receipt',
      'receipt.json',
    ]);
    assert.equal(
      query.status,
      0,
      `query exited ${query.status}\n${query.stderr}`
    );
    assert.match(query.stdout, /Top 1 hit\(s\):/u);
    assert.match(query.stdout, /hello\.md/u);
    assert.match(query.stdout, /local-first retrieval engine/u);

    // knolo verify — the pack the flow just wrote.
    const verify = run(example, ['verify', 'dist/knowledge.knolo']);
    assert.equal(verify.status, 0, verify.stderr);
    assert.match(verify.stdout, /"verified": true/u);
    assert.match(verify.stdout, /"format": "v4"/u);

    // knolo inspect — the same pack.
    const inspect = run(example, ['inspect', 'dist/knowledge.knolo']);
    assert.equal(inspect.status, 0, inspect.stderr);
    assert.match(inspect.stdout, /"format": "v4"/u);
    assert.match(inspect.stdout, /"docs": 1/u);

    // knolo explain — the receipt the query wrote, verified against the pack.
    const explain = run(example, [
      'explain',
      'receipt.json',
      '--pack',
      'dist/knowledge.knolo',
    ]);
    assert.equal(explain.status, 0, explain.stderr);
    assert.match(explain.stdout, /"verified": true/u);
    assert.match(explain.stdout, /"decision": "answer"/u);
    assert.match(explain.stdout, /"query": "what is knolo"/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the flow fails closed with the CLI errors the config implies', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-node-cli-rag-'));
  const example = path.join(dir, 'examples', 'node-cli-rag');
  await cp(here, example, { recursive: true });
  // The example ships no dist/ in git, but a previous local build may have
  // left one behind. Copy only the tracked files a fresh clone has.
  await rm(path.join(example, 'dist'), { recursive: true, force: true });
  try {
    // query before build: the configured output pack does not exist yet.
    const missing = run(example, ['query', 'What is KnoLo?']);
    assert.notEqual(missing.status, 0);
    assert.ok(
      /Pack file not found at/u.test(missing.stderr) ||
        /Pack file not found at/u.test(missing.stdout),
      `expected a pack-not-found error, got ${missing.stdout}${missing.stderr}`
    );

    // build with an unsupported file type configured directly as a source
    // (a directory walk silently skips unsupported files, so point the
    // source path at the file itself).
    const configPath = path.join(example, 'knolo.config.json');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    config.sources = [{ name: 'docs', path: './docs/hello.exe' }];
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
    await cp(
      path.join(example, 'docs', 'hello.md'),
      path.join(example, 'docs', 'hello.exe')
    );
    const unsupported = run(example, ['build']);
    assert.notEqual(unsupported.status, 0);
    assert.ok(
      /Unsupported file type|No supported files found/u.test(
        unsupported.stderr + unsupported.stdout
      ),
      `expected an unsupported-type error, got ${unsupported.stdout}${unsupported.stderr}`
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
