import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  JOBS,
  jobInputs,
  planWorkflow,
  readWorkspaces,
  repoRoot,
} from './ci-plan.mjs';

const workspaces = readWorkspaces();
const workflowDir = path.join(repoRoot, '.github/workflows');
const readWorkflow = (name) =>
  readFileSync(path.join(workflowDir, `${name}.yml`), 'utf8').replaceAll(
    '\r\n',
    '\n'
  );

/** Split a workflow into its jobs. Job ids are the only keys at two spaces. */
function jobBlocks(source) {
  const [, body] = source.split('\njobs:\n');
  const blocks = new Map();
  for (const part of `\n${body}`.split(/\n(?= {2}[\w-]+:\n)/).slice(1)) {
    const id = /^ {2}([\w-]+):\n/.exec(part)[1];
    blocks.set(id, part);
  }
  return blocks;
}

const running = (workflow, files) =>
  Object.entries(planWorkflow(workflow, files, workspaces))
    .filter(([, { run }]) => run)
    .map(([id]) => id);
const runningAnywhere = (files) =>
  Object.keys(JOBS).flatMap((workflow) =>
    running(workflow, files).map((id) => `${workflow}/${id}`)
  );
const everyJob = Object.entries(JOBS).flatMap(([workflow, jobs]) =>
  Object.keys(jobs).map((id) => `${workflow}/${id}`)
);
const smokes = Object.keys(JOBS.ci).filter((id) => id !== 'knolo-verify-action');

test('every conditional job is in the plan, and every planned job is conditional', () => {
  for (const file of readdirSync(workflowDir)) {
    if (!file.endsWith('.yml')) continue;
    const name = file.slice(0, -'.yml'.length);
    const blocks = jobBlocks(readWorkflow(name));
    const planned = Object.keys(JOBS[name] ?? {});
    const conditional = [...blocks]
      .filter(([, block]) => block.includes('needs.plan.outputs.run'))
      .map(([id]) => id);
    // An unknown id would read as false and skip its job without a word.
    assert.deepEqual(conditional.sort(), planned.sort(), file);
    for (const id of planned) {
      assert.ok(
        blocks
          .get(id)
          .includes(
            `\n    needs: plan\n    if: fromJSON(needs.plan.outputs.run)['${id}']\n`
          ),
        `${file}: ${id} does not read its own entry of the plan`
      );
    }
    if (planned.length > 0)
      assert.ok(
        blocks
          .get('plan')
          ?.includes(`run: node scripts/ci-plan.mjs --workflow ${name}\n`),
        `${file}: the plan job plans another workflow`
      );
  }
});

test('the main Linux job has no condition', () => {
  const block = jobBlocks(readWorkflow('ci')).get('test');
  assert.doesNotMatch(block, /\n {4}(needs|if):/);
  assert.match(block, /\n {6}- run: npm test\n/);
});

test('only pull request runs are cancelled', () => {
  for (const name of [...Object.keys(JOBS), 'adapter-paths', 'zed-extension']) {
    const source = readWorkflow(name);
    // run_id is different for each push, so branch pushes never share a group.
    assert.ok(
      source.includes(
        [
          'concurrency:',
          '  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.run_id }}',
          "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
        ].join('\n')
      ),
      name
    );
  }
});

test('a job runs when a file that its steps name changes', () => {
  const top = readdirSync(repoRoot).filter((name) => !name.startsWith('.'));
  const named = new RegExp(`(?<![\\w/.-])(?:${top.join('|')})/[\\w./-]+`, 'g');
  let checked = 0;
  for (const [workflow, jobs] of Object.entries(JOBS)) {
    const blocks = jobBlocks(readWorkflow(workflow));
    for (const id of Object.keys(jobs)) {
      const block = blocks.get(id);
      const files = [...block.matchAll(named)].map(([file]) => file);
      for (const [, name] of block.matchAll(/--workspace (@knolo\/[\w-]+)/g))
        files.push(`${workspaces.get(name).folder}src/index.ts`);
      for (const file of files) {
        if (/\/target\/|\/dist\//.test(file)) continue;
        checked += 1;
        const changed =
          existsSync(path.join(repoRoot, file)) &&
          statSync(path.join(repoRoot, file)).isDirectory()
            ? `${file.replace(/\/$/, '')}/changed`
            : file;
        assert.ok(
          running(workflow, [changed]).includes(id),
          `${workflow}/${id} uses ${file}, but a change to it skips the job`
        );
      }
    }
  }
  assert.ok(checked > 60, `only ${checked} files were checked`);
});

test('the plan names only paths that exist', () => {
  for (const jobs of Object.values(JOBS)) {
    for (const [id, job] of Object.entries(jobs)) {
      for (const file of jobInputs(job, workspaces).patterns)
        assert.ok(existsSync(path.join(repoRoot, file)), `${id}: ${file}`);
    }
  }
});

/** Repository paths in a test file, written as 'a/b' or as path.join('a', 'b'). */
function pathsNamedIn(source) {
  const found = new Set();
  const literal = /'([^'\n]*)'|"([^"\n]*)"|`([^`$\n]*)`/g;
  const add = (value) => {
    const file = path.posix.normalize(value).replace(/^(?:\.\.\/)+/, '');
    if (/^[\w.-]+\/[\w./-]+$/.test(file)) found.add(file);
  };
  for (const match of source.matchAll(literal))
    add(match[1] ?? match[2] ?? match[3]);
  for (const [list] of source.matchAll(/(?:'[^'\n]*'\s*,\s*)+'[^'\n]*'/g))
    add([...list.matchAll(/'([^'\n]*)'/g)].map((part) => part[1]).join('/'));
  return found;
}

// Named in a test that writes its own files with these names to a temp folder.
const NOT_READ = new Set(['docs/guides']);

function* testFiles(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) yield* testFiles(file);
    else if (/\.[cm]?js$/.test(entry.name)) yield file;
  }
}

test('files that a routed test suite names are inputs of its job', () => {
  const missing = [];
  for (const [workflow, jobs] of Object.entries(JOBS)) {
    for (const [id, job] of Object.entries(jobs)) {
      for (const name of job.test ?? []) {
        const folder = path.join(repoRoot, workspaces.get(name).folder, 'test');
        for (const file of testFiles(folder)) {
          for (const read of pathsNamedIn(readFileSync(file, 'utf8'))) {
            const target = path.join(repoRoot, read);
            if (
              NOT_READ.has(read) ||
              !existsSync(target) || /(^|\/)(dist|node_modules)(\/|$)/.test(read))
              continue;
            const changed = statSync(target).isDirectory()
              ? `${read.replace(/\/$/, '')}/changed`
              : read;
            if (!running(workflow, [changed]).includes(id))
              missing.push(`${path.relative(repoRoot, file)} names ${read}`);
          }
        }
      }
    }
  }
  assert.deepEqual(
    [...new Set(missing)],
    [],
    'add these paths to TEST_READS in scripts/ci-plan.mjs'
  );
});

test('documentation and new examples need only the main job', () => {
  assert.deepEqual(runningAnywhere(['docs/README.md', 'CONTRIBUTING.md']), []);
  assert.deepEqual(
    runningAnywhere([
      'examples/new-host/smoke.mjs',
      'spec/KIP-0007-eql-v1.md',
    ]),
    []
  );
});

test('a host example runs its own smoke', () => {
  assert.deepEqual(runningAnywhere(['examples/agno/smoke.py']), [
    'ci/agno-smoke',
  ]);
});

test('the fixture that every host smoke loads runs every host smoke', () => {
  assert.deepEqual(
    running('ci', ['examples/google_adk_python/prepare-fixture.mjs']),
    smokes
  );
});

test('core source runs everything that builds core', () => {
  assert.deepEqual(
    runningAnywhere(['packages/core/src/index.ts']),
    everyJob.filter(
      (id) => id !== 'ci/knolo-verify-action' && id !== 'python-ci/test'
    )
  );
});

test('a core test runs the core suites, not the jobs that only build core', () => {
  assert.deepEqual(runningAnywhere(['packages/core/test/new.test.mjs']), [
    'node-platform-unit-tests/packages',
  ]);
});

test('a dependency of the MCP server runs the host smokes', () => {
  assert.deepEqual(running('ci', ['packages/knolo-tools/src/index.ts']), smokes);
});

test('Rust and Python changes run the jobs that read them', () => {
  assert.deepEqual(runningAnywhere(['packages/core-rust/src/lib.rs']), [
    'icp-ci/icp-unit',
  ]);
  assert.deepEqual(runningAnywhere(['packages/core-python/src/knolo/v5.py']), [
    'python-ci/test',
  ]);
  // The Python suite replays these cases too.
  assert.deepEqual(
    runningAnywhere(['packages/core-rust/tests/fixtures/kar-v1/cases.json']),
    ['icp-ci/icp-unit', 'python-ci/test']
  );
});

test('one file in a large change is enough to run a job', () => {
  const docs = Array.from({ length: 500 }, (_, i) => `docs/page-${i}.md`);
  assert.deepEqual(
    runningAnywhere([...docs, 'packages/core-python/pyproject.toml']),
    ['python-ci/test']
  );
});

test('shared, unknown and missing changes run every job', () => {
  for (const file of [
    '.github/workflows/zed-extension.yml',
    '.github/actions/knolo-verify/run.mjs',
    'package-lock.json',
    'package.json',
    'packages/n8n-nodes-knolo/stubs/isolated-vm/package.json',
    'packages/reflex/package.json',
    'packages/new-package/src/index.ts',
    'scripts/ci-plan.mjs',
    'new-folder/file.txt',
    'new-file.json',
  ])
    assert.deepEqual(runningAnywhere(['docs/README.md', file]), everyJob, file);
  assert.deepEqual(runningAnywhere([]), everyJob);
  assert.deepEqual(runningAnywhere(undefined), everyJob);
});

test('a workflow run plans the merge commit of its pull request', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-ci-plan-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
      { cwd: root, encoding: 'utf8', stdio: 'pipe' }
    );
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  const plan = (event) => {
    const output = path.join(root, '..', `${path.basename(root)}.out`);
    t.after(() => rmSync(output, { force: true }));
    writeFileSync(output, '');
    const result = spawnSync(
      process.execPath,
      ['scripts/ci-plan.mjs', '--workflow', 'python-ci'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_EVENT_NAME: event,
          GITHUB_OUTPUT: output,
          GITHUB_STEP_SUMMARY: '',
        },
      }
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(/^run=(.*)\n$/.exec(readFileSync(output, 'utf8'))[1]).test;
  };

  git('init', '-q', '-b', 'base');
  mkdirSync(path.join(root, 'scripts'));
  cpSync(
    path.join(repoRoot, 'scripts/ci-plan.mjs'),
    path.join(root, 'scripts/ci-plan.mjs')
  );
  for (const { folder } of workspaces.values())
    write(
      `${folder}package.json`,
      readFileSync(path.join(repoRoot, folder, 'package.json'), 'utf8')
    );
  write('packages/core-python/old name.py', 'x = 1\n'.repeat(20));
  write('docs/a.md', 'a\n');
  git('add', '-A');
  git('commit', '-qm', 'base');

  const merge = (branch, change) => {
    git('checkout', '-q', '-b', branch, 'base');
    change();
    git('add', '-A');
    git('commit', '-qm', branch);
    git('checkout', '-q', '--detach', 'base');
    git('merge', '-q', '--no-ff', '-m', 'merge', branch);
  };

  merge('docs-only', () => write('docs/a.md', 'b\n'));
  assert.equal(plan('pull_request'), false);
  assert.equal(plan('push'), true, 'a push runs every job');

  merge('moved-out', () =>
    renameSync(
      path.join(root, 'packages/core-python/old name.py'),
      path.join(root, 'docs/new name.py')
    )
  );
  assert.equal(plan('pull_request'), true, 'the old path of a rename counts');

  merge('deleted', () =>
    rmSync(path.join(root, 'packages/core-python/old name.py'))
  );
  assert.equal(plan('pull_request'), true, 'a deleted file counts');

  git('checkout', '-q', 'docs-only');
  assert.equal(plan('pull_request'), true, 'no merge commit, so run every job');
});
