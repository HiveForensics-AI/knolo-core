// Offline CI fixture test for examples/ci-receipt-verify.
// Validates knolo-receipt-verify.yml pins, runs .github/actions/knolo-verify/run.mjs
// against both the valid committed bundle (must pass) and a tampered copy (must
// fail closed), and confirms knolo receipt cite emits knolo-verified-answer-v1.
// Usage: node examples/ci-receipt-verify/test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const actionRunner = path.join(
  repoRoot,
  '.github/actions/knolo-verify/run.mjs'
);
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const workflowPath = path.join(here, 'knolo-receipt-verify.yml');
const bundleRel = 'examples/ci-receipt-verify/query.receipt.json';
const imageRel = 'examples/glama/demo.v5';

const workflow = await readFile(workflowPath, 'utf8');
assert.match(
  workflow,
  /cli-version:\s*['"]?6\.2\.13['"]?/,
  'workflow must pin cli-version 6.2.13'
);
assert.ok(
  workflow.includes(`${bundleRel}=${imageRel}`),
  'workflow must verify the committed query.receipt.json against demo.v5'
);

const bundleJson = JSON.parse(
  await readFile(path.join(repoRoot, bundleRel), 'utf8')
);
assert.equal(bundleJson.version, 'knolo-receipt-bundle-v1');
assert.equal(bundleJson.redacted?.caller, true, 'fixture should redact caller');

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-ci-receipt-test-'));

async function runAction(inputs, label) {
  const outputFile = path.join(tmpRoot, `${label}.output`);
  const summaryFile = path.join(tmpRoot, `${label}.summary.md`);
  await writeFile(outputFile, '', 'utf8');
  await writeFile(summaryFile, '', 'utf8');

  const proc = spawnSync(process.execPath, [actionRunner], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      GITHUB_WORKSPACE: repoRoot,
      GITHUB_OUTPUT: outputFile,
      GITHUB_STEP_SUMMARY: summaryFile,
      RUNNER_TEMP: tmpRoot,
      KNOLO_VERIFY_TEST_BIN: '1',
      KNOLO_BIN: cliBin,
      INPUTS_JSON: JSON.stringify(inputs),
    },
  });
  assert.ifError(proc.error);
  const outputRaw = await readFile(outputFile, 'utf8');
  const outputs = Object.fromEntries(
    outputRaw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf('=');
        return [line.slice(0, idx), line.slice(idx + 1)];
      })
  );
  const summary = await readFile(summaryFile, 'utf8');
  const results = outputs.results
    ? JSON.parse(await readFile(outputs.results, 'utf8'))
    : [];
  return { proc, outputs, summary, results };
}

try {
  // 1. Positive path: valid image + valid portable receipt bundle must pass.
  const passRun = await runAction(
    {
      'cli-version': '6.2.11',
      images: imageRel,
      'receipt-bundles': `${bundleRel}=${imageRel}`,
      summary: 'true',
    },
    'pass'
  );
  assert.equal(
    passRun.proc.status,
    0,
    `valid bundle must pass: ${passRun.proc.stderr || passRun.proc.stdout}`
  );
  assert.equal(passRun.outputs.passed, 'true');
  assert.equal(passRun.results.length, 2);
  assert.ok(
    passRun.results.every((row) => row.status === 'pass'),
    `expected all pass rows, got ${JSON.stringify(passRun.results)}`
  );
  assert.match(
    passRun.summary,
    /Verification checks integrity against declared evidence\. It does not mean a claim is true\./
  );

  // 2. Negative path: tampering with the bundle must fail closed (exit 1).
  const tampered = structuredClone(bundleJson);
  tampered.receipt.queryResult.plan.textQuery.terms = [
    { text: 'tampered', phrase: false },
  ];
  const tamperedPath = path.join(tmpRoot, 'tampered.receipt.json');
  await writeFile(
    tamperedPath,
    `${JSON.stringify(tampered, null, 2)}\n`,
    'utf8'
  );

  const failRun = await runAction(
    {
      'cli-version': '6.2.11',
      images: imageRel,
      'receipt-bundles': `${tamperedPath}=${path.join(repoRoot, imageRel)}`,
      summary: 'true',
    },
    'fail'
  );
  assert.equal(
    failRun.proc.status,
    1,
    'tampered receipt bundle must fail closed with exit code 1'
  );
  assert.equal(failRun.outputs.passed, 'false');
  const bundleRow = failRun.results.find(
    (row) => row.check === 'receipt bundle verify'
  );
  assert.equal(bundleRow?.status, 'fail');

  // 3. Direct CLI cite check: produces knolo-verified-answer-v1 for the valid bundle.
  const cited = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', bundleRel, '--pack', imageRel],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.ifError(cited.error);
  assert.equal(
    cited.status,
    0,
    `knolo receipt cite failed: ${cited.stderr || cited.stdout}`
  );
  const answer = JSON.parse(cited.stdout);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
  assert.equal(answer.pack?.stateRoot, bundleJson.pack.stateRoot);

  console.log(
    JSON.stringify(
      {
        ok: true,
        validBundlePassed: true,
        tamperedBundleFailedClosed: true,
        citedAnswerVersion: answer.version,
        stateRoot: answer.pack.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
