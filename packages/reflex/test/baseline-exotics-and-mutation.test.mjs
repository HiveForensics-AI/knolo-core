import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReflexVariantsV1 } from '../dist/index.js';

const baseTasks = [{ id: 't1', family: 'support', query: 'reset account' }];
const baseVariants = [
  {
    id: 'v1',
    model: {
      modelId: 'm1',
      revision: 'r1',
      run: async () => ({ failure: false }),
    },
  },
];

test('compareReflexVariantsV1 rejects exotic built-ins for options, tasks, variants, and results', async () => {
  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    new Error('x'),
    new Uint8Array([1]),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    (function () {
      return arguments;
    })(),
  ];

  for (const exotic of exotics) {
    await assert.rejects(
      () => compareReflexVariantsV1(baseTasks, baseVariants, exotic),
      /Comparison options must be an object/i
    );
    await assert.rejects(
      () =>
        compareReflexVariantsV1(
          [Object.assign(exotic, baseTasks[0])],
          baseVariants
        ),
      /Evaluation tasks require/i
    );
    await assert.rejects(
      () =>
        compareReflexVariantsV1(baseTasks, [
          {
            id: 'v1',
            model: {
              modelId: 'm1',
              revision: 'r1',
              run: async () => Object.assign(exotic, { failure: false }),
            },
          },
        ]),
      /boolean failure flag/i
    );
  }
});

test('compareReflexVariantsV1 rejects forged Map prototypes in session and detects mid-traversal array mutation', async () => {
  // Forged Map prototype passes instanceof Map but has no Map internal slot.
  const fakeMap = Object.create(Map.prototype);
  await assert.rejects(
    () =>
      compareReflexVariantsV1(baseTasks, [
        {
          ...baseVariants[0],
          session: {
            reader: {},
            manifest: {},
            lexicalPack: {},
            config: { namespace: 'ns' },
            atoms: fakeMap,
            bundles: fakeMap,
            projections: fakeMap,
          },
        },
      ]),
    /Reflex session/i
  );

  // Mid-traversal mutation of tasks array fails closed.
  const mutatingTasks = [baseTasks[0]];
  Object.defineProperty(mutatingTasks, 0, {
    enumerable: true,
    get() {
      mutatingTasks.push({ id: 't2', family: 'support', query: 'injected' });
      return baseTasks[0];
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(mutatingTasks, baseVariants),
    /mutated during traversal/i
  );

  // Mid-traversal mutation of variants array fails closed.
  const mutatingVariants = [baseVariants[0]];
  Object.defineProperty(mutatingVariants, 0, {
    enumerable: true,
    get() {
      mutatingVariants.push({
        id: 'v2',
        model: {
          modelId: 'm2',
          revision: 'r1',
          run: async () => ({ failure: false }),
        },
      });
      return baseVariants[0];
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(baseTasks, mutatingVariants),
    /mutated during traversal/i
  );

  // Invalid proxy length (-0) on tasks fails closed.
  const negZeroTasks = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(negZeroTasks, baseVariants),
    /valid array/i
  );
});

test('compareReflexVariantsV1 accepts a model that is a module or a class instance', async () => {
  const source =
    "export const modelId = 'm1', revision = 'r1';" +
    'export const run = async () => ({ failure: false });';
  const asModule = await import(
    `data:text/javascript,${encodeURIComponent(source)}`
  );
  class CachingModel extends Map {
    modelId = 'm1';
    revision = 'r1';
    async run() {
      return { failure: false };
    }
  }
  class NamedModel {
    modelId = 'm1';
    revision = 'r1';
    get [Symbol.toStringTag]() {
      return 'NamedModel';
    }
    async run() {
      return { failure: false };
    }
  }
  for (const model of [asModule, new CachingModel(), new NamedModel()]) {
    const report = await compareReflexVariantsV1(baseTasks, [
      { id: 'v1', model },
    ]);
    assert.equal(report.variants.length, 1);
  }
});
