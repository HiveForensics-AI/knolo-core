import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReflexVariantsV1 } from '../dist/index.js';

const baseTasks = [
  { id: 't1', family: 'support', query: 'reset account' },
  { id: 't2', family: 'support', query: 'unlock account' },
];

const okModel = {
  modelId: 'm',
  revision: 'r1',
  run: async () => ({ failure: false }),
};

test('compareReflexVariantsV1 rejects shallow null-field and inherited sessions fail-fast', async () => {
  let called = 0;
  const spyModel = {
    modelId: 'm',
    revision: 'r1',
    run: async () => {
      called += 1;
      return { failure: false };
    },
  };
  const fakeSessions = [
    { lexicalPack: null, manifest: null, reader: null },
    Object.create({ lexicalPack: {}, manifest: {}, reader: {} }),
    {
      lexicalPack: {},
      manifest: {},
      reader: {},
      config: { namespace: '' },
      atoms: new Map(),
      bundles: new Map(),
      projections: new Map(),
    },
  ];
  for (const session of fakeSessions) {
    await assert.rejects(
      () =>
        compareReflexVariantsV1([], [{ id: 'v1', session, model: spyModel }]),
      /session must be a Reflex session/i
    );
  }
  assert.equal(called, 0);
});

test('compareReflexVariantsV1 computes overflow-safe meanLatencyMs and guards totalOutputTokens safe integer overflow', async () => {
  const largeLatencyReport = await compareReflexVariantsV1(baseTasks, [
    {
      id: 'v1',
      model: {
        modelId: 'm',
        revision: 'r1',
        run: async () => ({ failure: false, latencyMs: 1e308 }),
      },
    },
  ]);
  assert.equal(
    Number.isFinite(largeLatencyReport.variants[0].meanLatencyMs),
    true
  );
  assert.equal(largeLatencyReport.variants[0].meanLatencyMs, 1e308);

  await assert.rejects(
    () =>
      compareReflexVariantsV1(baseTasks, [
        {
          id: 'v1',
          model: {
            modelId: 'm',
            revision: 'r1',
            run: async () => ({
              failure: false,
              outputTokens: Number.MAX_SAFE_INTEGER,
            }),
          },
        },
      ]),
    /totalOutputTokens exceeds safe integer range/i
  );
});

test('compareReflexVariantsV1 enforces own fields on tasks, variants, and results and rejects sparse arrays', async () => {
  const inheritedTask = Object.create({
    id: 't1',
    family: 'support',
    query: 'hello',
  });
  await assert.rejects(
    () =>
      compareReflexVariantsV1([inheritedTask], [{ id: 'v1', model: okModel }]),
    /Evaluation tasks require IDs, families, and queries/i
  );

  const sparseTasks = [baseTasks[0]];
  sparseTasks.length = 2;
  await assert.rejects(
    () => compareReflexVariantsV1(sparseTasks, [{ id: 'v1', model: okModel }]),
    /Evaluation tasks require IDs, families, and queries/i
  );

  const inheritedVariant = Object.create({ id: 'v1', model: okModel });
  await assert.rejects(
    () => compareReflexVariantsV1(baseTasks, [inheritedVariant]),
    /Evaluation variants require IDs and model identities/i
  );

  await assert.rejects(
    () =>
      compareReflexVariantsV1(baseTasks, [
        {
          id: 'v1',
          model: {
            modelId: 'm',
            revision: 'r1',
            run: async () => Object.create({ failure: false }),
          },
        },
      ]),
    /boolean failure flag/i
  );

  // Inherited policyViolation/outputTokens on result are ignored (treated as absent).
  const report = await compareReflexVariantsV1(
    [baseTasks[0]],
    [
      {
        id: 'v1',
        model: {
          modelId: 'm',
          revision: 'r1',
          run: async () =>
            Object.assign(
              Object.create({ policyViolation: true, outputTokens: 99 }),
              { failure: false }
            ),
        },
      },
    ]
  );
  assert.equal(report.variants[0].policyViolations, 0);
  assert.equal(report.variants[0].totalOutputTokens, 0);
});
