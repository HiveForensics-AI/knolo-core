import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const workflow = readFileSync(
  path.join(here, '../node-platform-unit-tests.yml'),
  'utf8'
);

test('covers Windows and macOS without replacing the existing Linux job', () => {
  assert.ok(workflow.includes('os: [windows-latest, macos-latest]'));
  assert.ok(workflow.includes('runs-on: ${{ matrix.runner || matrix.os }}'));
  assert.match(
    workflow,
    /include:\s*\n\s*- os: macos-latest\s*\n\s*runner: macos-15-intel/
  );
  assert.ok(workflow.includes('fail-fast: false'));
  assert.match(workflow, /\n  pull_request:/);
  assert.match(workflow, /\n  push:/);
});

test('installs pinned dependencies and runs the packages and shared tools service', () => {
  assert.ok(workflow.includes('node-version: 20'));
  assert.ok(workflow.includes('run: npm ci'));
  for (const name of ['core', 'cli', 'box', 'mcp', 'tools']) {
    assert.ok(
      workflow.includes('run: npm run test --workspace @knolo/' + name)
    );
  }
});

test('keeps pull request jobs read only, without secret inputs', () => {
  assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/);
  assert.doesNotMatch(workflow, /pull_request_target|write-all|secrets\./);
});

test('executes workflow contract assertions on each platform', () => {
  assert.ok(
    workflow.includes(
      'node --test .github/workflows/test/node-platform-unit-tests.test.mjs'
    )
  );
});

test('builds the Box fixture before CLI tests so Windows does not spawn the npm shim', () => {
  const build = workflow.indexOf('run: npm run build --workspace @knolo/box');
  const cli = workflow.indexOf('run: npm run test --workspace @knolo/cli');
  assert.ok(build >= 0);
  assert.ok(build < cli);
});

test('builds MCP before Box so the Box launcher can invoke knolo-mcp', () => {
  const mcp = workflow.indexOf('run: npm run test --workspace @knolo/mcp');
  const box = workflow.indexOf('run: npm run test --workspace @knolo/box');
  assert.ok(mcp >= 0);
  assert.ok(mcp < box);
});
