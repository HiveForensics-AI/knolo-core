# CI routing

A pull request runs the CI jobs that read a file it changes. A push to `main`
or `staging` runs every job of the workflows that it starts.

`scripts/ci-plan.mjs` makes the plan. Each routed workflow starts with a `plan`
job that lists the changed files, and the other jobs run or skip on its answer.
The run summary shows each job with the file that caused it to run.

## What always runs

The `test` job in `ci.yml` has no condition. It runs the release gate, the Rust
vectors, all workspace tests and the TrustBench on every push.

Every job also runs when:

- the change touches `.github/`, `.gitattributes`, `.npmrc`, the root
  `package.json` or `package-lock.json`, any `package.json` under `packages/`,
  or the planner;
- a changed path is one that the planner does not know, such as a new package;
- the planner cannot read the change.

## See the plan for your branch

```bash
node scripts/ci-plan.mjs --base origin/staging
node scripts/ci-plan.mjs --files packages/core/src/index.ts
```

## Add or change a job

A job without a condition always runs, so a new job works without any change
here. To let it skip:

1. Add it to `JOBS` in `scripts/ci-plan.mjs` with the workspaces that it builds
   or tests and the other paths that it reads. A host smoke is one line.
2. Add `needs: plan` and
   `if: fromJSON(needs.plan.outputs.run)['<job id>']` to the job.
3. Run `node --test scripts/ci-plan.test.mjs`.

The test fails when a condition names a job that is not in the plan, when a job
would skip a change to a file that its own steps name, and when a routed test
suite names a repository file that is missing from `TEST_READS`.

## Where the inputs come from

Workspace dependencies come from the `package.json` files. The rest was traced:
each routed suite ran under `strace`, and every tracked file that it opened is
an input of its job. This found reads that the package graph does not show. The
Python suite reads the KAR and KITE cases of the Rust package, for example, and
the MCP suite reads four pages under `docs/integrations/`.

To trace a suite again on Linux:

```bash
strace -f -y -e trace=open,openat -o reads.log npm test --workspace @knolo/mcp
```

The traces ran on Linux. A test that reads a file only on Windows or macOS is
covered when it names the path in its source, because the plan test checks that.

## Measure the effect

```bash
node scripts/ci-replay.mjs
git fetch origin '+refs/pull/*/head:refs/remotes/pr/*'
node scripts/ci-replay.mjs --base origin/staging --heads 'refs/remotes/pr/*' --last 1000
```

The first command replays the last 200 merges, the last one replays pull request
branches. Job times are fixed averages, so read the minutes as an estimate.

## Cancelled runs

A new push to a pull request cancels the older run of the same workflow. Pushes
to branches have a group of their own for each run and always finish.

## Required checks

GitHub reports a job that its condition skipped as successful, so a skipped job
does not block a merge. A skipped matrix job is reported once, without a check
for each matrix value. If branch protection requires a single matrix check, such
as `test (3.12)`, require the `test` job of `ci.yml` instead.
