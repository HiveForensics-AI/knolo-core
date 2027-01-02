#!/usr/bin/env node
// Replays the CI plan on past changes and adds up the jobs that it would skip.
//
//   node scripts/ci-replay.mjs                       last 200 merges of HEAD
//   node scripts/ci-replay.mjs --last 500 --list     one line for each merge
//   node scripts/ci-replay.mjs --base origin/staging --heads 'refs/remotes/pr/*'
import { execFileSync } from 'node:child_process';
import {
  changedFiles,
  JOBS,
  planWorkflow,
  readWorkspaces,
  repoRoot,
} from './ci-plan.mjs';

// Runner seconds of each job, from successful runs on 26 and 27 December 2026.
// A matrix job has one number for each runner. These set the scale of the
// estimate only, the plan does not use them.
const PLAN_SECONDS = 10;
const ALWAYS = { ci: { test: [766] } };
const SECONDS = {
  ci: {
    'knolo-verify-action': [11],
    'adk-smoke': [54],
    'agent-framework-smoke': [47],
    'adk-js-smoke': [41],
    'openai-agents-js-smoke': [36],
    'openai-agents-python-smoke': [52],
    'strands-agents-js-smoke': [44],
    'strands-agents-python-smoke': [53],
    'pydantic-ai-smoke': [51],
    'langflow-smoke': [75],
    'dify-smoke': [50],
    'agno-smoke': [56],
    'agentscope-smoke': [54],
    'open-webui-smoke': [41],
    'haystack-smoke': [55],
    'smolagents-smoke': [53],
    'crewai-smoke': [74],
    'docker-smoke': [68],
  },
  'icp-ci': { 'icp-unit': [106] },
  'node-platform-unit-tests': { packages: [396, 271] },
  'python-ci': { test: [25, 14, 11, 14] },
};

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

function git(...args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

function parse(argv) {
  const options = { last: 200, list: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--list') options.list = true;
    else if (argv[i] === '--last') options.last = Number(argv[(i += 1)]);
    else if (argv[i] === '--base') options.base = argv[(i += 1)];
    else if (argv[i] === '--heads') options.heads = argv[(i += 1)];
    else throw new Error(`Unknown option: ${argv[i]}`);
  }
  if (!Number.isSafeInteger(options.last) || options.last < 1)
    throw new Error('--last needs a positive whole number');
  if (Boolean(options.base) !== Boolean(options.heads))
    throw new Error('--base and --heads go together');
  return options;
}

function changes({ last, base, heads }) {
  if (heads)
    return git(
      'for-each-ref',
      '--sort=-committerdate',
      `--count=${last}`,
      '--format=%(refname)',
      heads
    )
      .split('\n')
      .filter(Boolean)
      .map((ref) => ({
        name: ref,
        files: changedFiles(git('merge-base', base, ref).trim(), ref),
      }));
  return git('log', '--first-parent', '--merges', `-n${last}`, '--format=%H %s')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const commit = line.slice(0, line.indexOf(' '));
      return {
        name: line.slice(line.indexOf(' ') + 1),
        files: changedFiles(`${commit}^1`, commit),
      };
    });
}

function main() {
  const options = parse(process.argv.slice(2));
  const workspaces = readWorkspaces();
  const total = { changes: 0, jobs: 0, seconds: 0 };
  const kept = { jobs: 0, seconds: 0 };
  const runs = new Map();
  for (const { name, files } of changes(options)) {
    if (files.length === 0) continue;
    total.changes += 1;
    const ran = [];
    for (const [workflow, jobs] of Object.entries(JOBS)) {
      kept.jobs += 1;
      kept.seconds += PLAN_SECONDS;
      for (const seconds of Object.values(ALWAYS[workflow] ?? {})) {
        for (const side of [total, kept]) {
          side.jobs += seconds.length;
          side.seconds += sum(seconds);
        }
      }
      const plan = planWorkflow(workflow, files, workspaces);
      for (const id of Object.keys(jobs)) {
        const seconds = SECONDS[workflow]?.[id];
        if (!seconds) throw new Error(`No time for ${workflow}/${id}`);
        total.jobs += seconds.length;
        total.seconds += sum(seconds);
        if (!plan[id].run) continue;
        kept.jobs += seconds.length;
        kept.seconds += sum(seconds);
        ran.push(id);
        const key = `${workflow} / ${id}`;
        runs.set(key, (runs.get(key) ?? 0) + 1);
      }
    }
    if (options.list) console.log(`${ran.length} jobs  ${name}`);
  }
  if (total.changes === 0) throw new Error('No changes to replay');
  const share = (key) => `${Math.round(100 - (100 * kept[key]) / total[key])}%`;
  const minutes = (seconds) => Math.round(seconds / 60);
  console.log(
    [
      `${total.changes} changes`,
      `jobs       ${total.jobs} -> ${kept.jobs}  (${share('jobs')} fewer)`,
      `minutes    ${minutes(total.seconds)} -> ${minutes(kept.seconds)}  (${share('seconds')} fewer)`,
      '',
      'Changes that run each job:',
      ...Object.entries(JOBS).flatMap(([workflow, jobs]) =>
        Object.keys(jobs).map((id) => {
          const count = runs.get(`${workflow} / ${id}`) ?? 0;
          const percent = Math.round((100 * count) / total.changes);
          return `  ${String(percent).padStart(3)}%  ${workflow} / ${id}`;
        })
      ),
    ].join('\n')
  );
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
