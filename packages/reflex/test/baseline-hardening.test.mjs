import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReflexVariantsV1 } from '../dist/index.js';

const tasks = [{ id: 't1', family: 'support', query: 'reset account' }];
const variant = (run) => [
  { id: 'v', model: { modelId: 'm', revision: 'r1', run } },
];

test('compareReflexVariantsV1 ignores inherited alpha and riskCeiling options', async () => {
  const inherited = Object.create({ alpha: 0.5, riskCeiling: 0.4 });
  const report = await compareReflexVariantsV1(
    tasks,
    variant(async () => ({ failure: false })),
    inherited
  );
  assert.equal(report.alpha, 0.05);
  assert.equal(report.riskCeiling, 0.05);

  const own = await compareReflexVariantsV1(
    tasks,
    variant(async () => ({ failure: false })),
    { alpha: 0.1 }
  );
  assert.equal(own.alpha, 0.1);
  assert.equal(own.riskCeiling, 0.05);
});

test('compareReflexVariantsV1 rejects negative-zero token and latency metrics', async () => {
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        variant(async () => ({ failure: false, outputTokens: -0 }))
      ),
    /outputTokens must be a non-negative integer/i
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        variant(async () => ({ failure: false, latencyMs: -0 }))
      ),
    /latencyMs must be a non-negative number/i
  );
});

test('compareReflexVariantsV1 rejects duplicate task IDs fail-fast', async () => {
  let calls = 0;
  const spy = async () => ((calls += 1), { failure: false });
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        [tasks[0], { ...tasks[0], query: 'other' }],
        variant(spy)
      ),
    /Duplicate task ID: t1\./
  );
  assert.equal(calls, 0);
});
