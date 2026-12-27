#!/usr/bin/env node
// Decides which CI jobs a pull request can affect. See docs/CI_ROUTING.md.
//
//   node scripts/ci-plan.mjs --base origin/staging     plan for a local branch
//   node scripts/ci-plan.mjs --files docs/README.md    plan for given paths
//   node scripts/ci-plan.mjs --workflow ci             used by the workflows
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

// A path that ends in "/" is a directory prefix. Every other path is one file.

// A change here can alter any job, so every job runs.
const RUN_EVERYTHING = [
  '.gitattributes',
  '.github/',
  '.npmrc',
  'package-lock.json',
  'package.json',
  'scripts/ci-plan.mjs',
];

// Paths that no routed job reads unless JOBS says so. The `test` job in ci.yml
// has no condition and covers them. A path outside this list runs everything.
const KNOWN = [
  '.agents/',
  '.dockerignore',
  '.gitignore',
  '.grok-plugin/',
  '.prettierrc.json',
  'CONTRIBUTING.md',
  'LICENSE',
  'NOTICE',
  'README.md',
  'conformance/',
  'docs/',
  'domains/',
  'examples/',
  'experiments/',
  'gemini-extension.json',
  'glama.json',
  'lhm.plugin.json',
  'packages/core-python/',
  'packages/core-rust/',
  'packages/icp-canister/',
  'packages/zed-extension/',
  'plugins/',
  'release/',
  'research/',
  'schemas/',
  'scripts/',
  'spec/',
  'tasks-500.json',
  'tests/',
  'trustbench/',
];

// Files outside its own folder that a package build reads.
const BUILD_READS = { '@knolo/core': ['schemas/'] };

// Files outside its own folder that a package test suite reads.
const TEST_READS = {
  '@knolo/box': [],
  '@knolo/cli': [
    '.gitignore',
    'README.md',
    'conformance/kar/',
    'docs/hub/COMMUNITY.md',
    'docs/skills/README.md',
    'domains/',
    'examples/agents/',
    'examples/flight-ops/',
    'examples/kar/',
    'examples/kar-ceg/',
    'examples/kar-coverage/',
    'examples/kar-v6/',
    'examples/kite-policy/',
    'examples/persona-chat/',
    'examples/skills/',
  ],
  '@knolo/core': [
    'conformance/',
    'domains/',
    'examples/kar-v6/',
    'examples/receipt-bundle/',
    'packages/cli/',
    'research/kar-1/',
    'schemas/',
    'scripts/check-v5-release.mjs',
    'scripts/run-node-tests.mjs',
    'spec/KAR-1.md',
    'spec/README.md',
  ],
  '@knolo/mcp': [
    '.agents/',
    'conformance/kar/',
    'docs/integrations/gemini-cli.md',
    'docs/integrations/librechat.md',
    'docs/integrations/openhands.md',
    'docs/integrations/zed.md',
    'examples/antigravity/',
    'examples/anythingllm/',
    'examples/gemini/',
    'examples/glama/',
    'examples/google_adk_python/prepare-fixture.mjs',
    'examples/kilo/',
    'examples/kite-policy/',
    'examples/librechat/',
    'examples/opencode/',
    'examples/openhands/',
    'examples/zed/',
    'gemini-extension.json',
    'packages/zed-extension/',
    'plugins/',
    'scripts/run-node-tests.mjs',
  ],
};

// Each host smoke builds the local MCP server and queries one shared fixture.
const hostSmoke = (example) => ({
  build: ['@knolo/mcp'],
  paths: [
    `examples/${example}/`,
    'examples/google_adk_python/prepare-fixture.mjs',
  ],
});

// Jobs that can be skipped, by workflow file name and job id.
//   build  workspaces that the job builds
//   test   workspaces whose test suite the job runs
//   paths  everything else that the job reads
export const JOBS = {
  ci: {
    'knolo-verify-action': {
      paths: ['conformance/packs/verified-v4.knolo'],
    },
    'adk-smoke': hostSmoke('google_adk_python'),
    'agent-framework-smoke': hostSmoke('microsoft_agent_framework_python'),
    'adk-js-smoke': hostSmoke('google_adk_js'),
    'openai-agents-js-smoke': hostSmoke('openai_agents_js'),
    'openai-agents-python-smoke': hostSmoke('openai_agents_python'),
    'strands-agents-js-smoke': hostSmoke('strands_agents_js'),
    'strands-agents-python-smoke': hostSmoke('strands_agents_python'),
    'pydantic-ai-smoke': hostSmoke('pydantic_ai'),
    'langflow-smoke': hostSmoke('langflow'),
    'dify-smoke': hostSmoke('dify'),
    'agno-smoke': hostSmoke('agno'),
    'agentscope-smoke': hostSmoke('agentscope'),
    'open-webui-smoke': hostSmoke('open-webui'),
    'haystack-smoke': hostSmoke('haystack'),
    'smolagents-smoke': hostSmoke('smolagents'),
    'crewai-smoke': hostSmoke('crewai'),
    'docker-smoke': {
      build: ['@knolo/mcp'],
      paths: [
        '.dockerignore',
        'examples/google_adk_python/prepare-fixture.mjs',
      ],
    },
  },
  'icp-ci': {
    'icp-unit': {
      // The CLI setup test builds Box when it finds no build.
      build: ['@knolo/box'],
      test: ['@knolo/cli'],
      paths: [
        'conformance/',
        'packages/core-rust/',
        'packages/icp-canister/',
        'scripts/check-icp-template-sync.sh',
      ],
    },
  },
  'node-platform-unit-tests': {
    packages: {
      test: ['@knolo/core', '@knolo/cli', '@knolo/mcp', '@knolo/box'],
    },
  },
  'python-ci': {
    test: {
      paths: [
        'conformance/',
        'packages/core-python/',
        // The Python suite replays the Rust KAR and KITE cases.
        'packages/core-rust/tests/fixtures/',
      ],
    },
  },
};

const covers = (pattern, file) =>
  pattern.endsWith('/') ? file.startsWith(pattern) : file === pattern;
const matches = (patterns, file) =>
  patterns.some((pattern) => covers(pattern, file));

/** Read the npm workspaces: name, folder, and the workspaces a build needs. */
export function readWorkspaces(root = repoRoot) {
  const found = new Map();
  for (const entry of readdirSync(path.join(root, 'packages'))) {
    let manifest;
    try {
      manifest = JSON.parse(
        readFileSync(path.join(root, 'packages', entry, 'package.json'), 'utf8')
      );
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue;
      throw error;
    }
    found.set(manifest.name, { folder: `packages/${entry}/`, manifest });
  }
  const byFolder = new Map(
    [...found].map(([name, { folder }]) => [folder, name])
  );
  // Workspaces named in a script, as "--workspace <name>" or "--prefix ../<dir>".
  const inScript = (script = '') => [
    ...[...script.matchAll(/(?:--workspace|-w)[= ](\S+)/g)].map((m) => m[1]),
    ...[...script.matchAll(/--prefix[= ]\.\.\/([\w-]+)(?=\s|$)/g)].map((m) =>
      byFolder.get(`packages/${m[1]}/`)
    ),
  ];
  const known = (names) => [...new Set(names)].filter((n) => found.has(n));
  return new Map(
    [...found].map(([name, { folder, manifest }]) => [
      name,
      {
        folder,
        buildNeeds: known([
          ...Object.keys(manifest.dependencies ?? {}),
          ...Object.keys(manifest.devDependencies ?? {}),
          ...Object.keys(manifest.peerDependencies ?? {}),
          ...inScript(manifest.scripts?.build),
        ]),
        testNeeds: known(inScript(manifest.scripts?.test)),
      },
    ])
  );
}

/** List what one job reads: patterns, and folders whose test/ does not count. */
export function jobInputs(job, workspaces) {
  const patterns = [...(job.paths ?? [])];
  const built = new Set();
  const queue = [...(job.build ?? [])];
  for (const name of job.test ?? []) {
    const workspace = workspaces.get(name);
    if (!workspace) throw new Error(`Unknown workspace in CI plan: ${name}`);
    if (!TEST_READS[name]) throw new Error(`No TEST_READS entry for ${name}`);
    patterns.push(workspace.folder, ...TEST_READS[name]);
    queue.push(name, ...workspace.testNeeds);
  }
  while (queue.length > 0) {
    const name = queue.pop();
    if (built.has(name)) continue;
    const workspace = workspaces.get(name);
    if (!workspace) throw new Error(`Unknown workspace in CI plan: ${name}`);
    built.add(name);
    patterns.push(...(BUILD_READS[name] ?? []));
    queue.push(...workspace.buildNeeds);
  }
  return {
    patterns,
    builtFolders: [...built].map((name) => workspaces.get(name).folder),
  };
}

function reads({ patterns, builtFolders }, file) {
  if (matches(patterns, file)) return true;
  return builtFolders.some(
    (folder) => file.startsWith(folder) && !file.startsWith(`${folder}test/`)
  );
}

/**
 * Plan one workflow. `files` is every added, changed and deleted path, or
 * undefined when the change is not known, which runs everything.
 */
export function planWorkflow(workflow, files, workspaces = readWorkspaces()) {
  const jobs = JOBS[workflow];
  if (!jobs) throw new Error(`Unknown workflow in CI plan: ${workflow}`);
  const all = (reason) =>
    Object.fromEntries(
      Object.keys(jobs).map((id) => [id, { run: true, reason }])
    );
  if (!files) return all('not a pull request, or the change is not known');
  if (files.length === 0) return all('the change lists no files');

  const folders = [...workspaces.values()].map(({ folder }) => folder);
  for (const file of files) {
    if (matches(RUN_EVERYTHING, file)) return all(`${file} affects every job`);
    // Manifests define the workspace graph, and `npm ci` reads them in most jobs.
    if (/^packages\/.+\/package\.json$/.test(file))
      return all(`${file} affects every job`);
    if (!matches(KNOWN, file) && !matches(folders, file))
      return all(`${file} is not a known path`);
  }
  return Object.fromEntries(
    Object.entries(jobs).map(([id, job]) => {
      const inputs = jobInputs(job, workspaces);
      const hit = files.find((file) => reads(inputs, file));
      return [
        id,
        hit
          ? { run: true, reason: `reads ${hit}` }
          : { run: false, reason: 'reads none of the changed files' },
      ];
    })
  );
}

function git(...args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Changed paths between two commits. A rename lists the old and the new path. */
export function changedFiles(base, head) {
  return git('diff', '--name-only', '--no-renames', '-z', base, head)
    .split('\0')
    .filter(Boolean);
}

/** Changed paths of the pull request that this workflow run checked out. */
function pullRequestFiles() {
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request') return undefined;
  try {
    // GitHub checks out a merge of the pull request into its base branch.
    const commits = git('rev-list', '--parents', '-n', '1', 'HEAD')
      .trim()
      .split(' ');
    if (commits.length !== 3) return undefined;
    return changedFiles('HEAD^1', 'HEAD');
  } catch (error) {
    console.log(
      `::warning::CI plan runs every job: ${printable(error.message)}`
    );
    return undefined;
  }
}

const printable = (text) => text.replace(/[^\x20-\x7e]|[`|<>\\]/g, '?');

function main(argv) {
  const [flag, ...values] = argv;
  if (flag === '--workflow' && values.length === 1) {
    const plan = planWorkflow(values[0], pullRequestFiles());
    const rows = Object.entries(plan).map(
      ([id, { run, reason }]) =>
        `| ${id} | ${run ? 'run' : 'skip'} | ${printable(reason)} |`
    );
    const table = ['| Job | Plan | Why |', '| --- | --- | --- |', ...rows];
    console.log(table.join('\n'));
    const run = Object.fromEntries(
      Object.entries(plan).map(([id, job]) => [id, job.run])
    );
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${table.join('\n')}\n`);
    if (process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT, `run=${JSON.stringify(run)}\n`);
    return;
  }
  let files;
  if (flag === '--base' && values.length === 1)
    files = changedFiles(git('merge-base', values[0], 'HEAD').trim(), 'HEAD');
  else if (flag === '--files' && values.length > 0) files = values;
  else {
    console.error(
      'Usage: ci-plan.mjs --base <ref> | --files <path>... | --workflow <name>'
    );
    process.exitCode = 2;
    return;
  }
  for (const workflow of Object.keys(JOBS)) {
    for (const [id, { run, reason }] of Object.entries(
      planWorkflow(workflow, files)
    ))
      console.log(
        `${run ? 'run ' : 'skip'}  ${workflow} / ${id}  (${printable(reason)})`
      );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main(process.argv.slice(2));
}
