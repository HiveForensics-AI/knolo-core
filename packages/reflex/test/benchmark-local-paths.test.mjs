import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const benchmark = fileURLToPath(
  new URL('../scripts/benchmark-local.mjs', import.meta.url)
);
const checker = fileURLToPath(
  new URL('../../../scripts/check-reflex-benchmark.mjs', import.meta.url)
);

function run(args, cwd, env) {
  const result = spawnSync(process.execPath, args, {
    cwd,
    env,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test('benchmark reports follow the invoking directory across npm workspaces', async (t) => {
  const caller = await mkdtemp(path.join(tmpdir(), 'reflex-report-'));
  t.after(() => rm(caller, { recursive: true, force: true }));
  const workspace = path.join(caller, 'workspace');
  await mkdir(workspace);
  const report = 'plan 计划.json';
  const env = { INIT_CWD: caller, REFLEX_TASKS_FILE: 'tasks.json' };
  await writeFile(
    path.join(caller, 'tasks.json'),
    JSON.stringify([{ id: 'case-1', family: 'docs', query: 'find a manual' }])
  );

  const stdout = run([benchmark, '--dry-run', report], workspace, env);
  assert.equal(JSON.parse(stdout).modelInferenceRun, false);
  assert.equal(await readFile(path.join(caller, report), 'utf8'), stdout);
  await assert.rejects(readFile(path.join(workspace, report)), {
    code: 'ENOENT',
  });
  run([checker, report], caller, {});

  const absolute = path.join(workspace, 'absolute.json');
  run([benchmark, absolute, '--dry-run'], workspace, env);
  assert.equal(await readFile(absolute, 'utf8'), stdout);

  run([benchmark, '--dry-run', 'direct.json'], workspace, {});
  run([checker, 'direct.json'], workspace, {});
});
