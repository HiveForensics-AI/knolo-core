import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  buildReflexImageV1,
  compareReflexVariantsV1,
  openReflexSessionV1,
} from '../dist/index.js';

test('compareReflexVariantsV1 rejects built-in non-record options/tasks/results, mid-iteration array mutation, lone surrogates, and isolates selectedAtomIds + cross-realm Map sessions', async () => {
  const validModel = {
    modelId: 'm1',
    async run(input) {
      input.selectedAtomIds.push('mutated-by-adapter');
      return { failure: false, outputTokens: 4, latencyMs: 1 };
    },
  };
  const tasks = [
    { id: 't1', family: 'qa', query: 'account recovery provider' },
  ];

  for (const badOpts of [new Date(), new Map(), new Set(), new Uint8Array(4)]) {
    await assert.rejects(
      () =>
        compareReflexVariantsV1(
          tasks,
          [{ id: 'v1', model: validModel }],
          badOpts
        ),
      /Comparison options must be an object/
    );
  }

  const { proxy: revokedOpts, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        [{ id: 'v1', model: validModel }],
        revokedOpts
      ),
    /Comparison options must be an object/
  );

  // Lone UTF-16 surrogates in task IDs fail closed.
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        [{ id: 't1\uD800', family: 'qa', query: 'q' }],
        [{ id: 'v1', model: validModel }]
      ),
    /Evaluation tasks require IDs/
  );

  // Mid-iteration tasks mutation via getter fails closed.
  const mutTasks = [
    {
      get id() {
        mutTasks.push({ id: 't2', family: 'qa', query: 'injected' });
        return 't1';
      },
      family: 'qa',
      query: 'q',
    },
  ];
  await assert.rejects(
    () => compareReflexVariantsV1(mutTasks, [{ id: 'v1', model: validModel }]),
    /Evaluation tasks require IDs/
  );

  // Build a real session, replace its Maps with cross-realm vm Maps, and verify cross-realm session + selectedAtomIds isolation.
  const atom = {
    schema: 'knolo.reflex.atom/v1',
    type: 'procedure',
    key: 'support.account-recovery',
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { steps: ['Identify the account provider.'] },
  };
  const atomId = digestDomain(
    'object',
    canonicalCbor({
      kind: 'metadata',
      bytes: canonicalCbor(atom),
      meta: {
        reflex_namespace: 'support',
        reflex_role: 'atom',
        reflex_schema: 'knolo.reflex.atom/v1',
        reflex_type: 'procedure',
      },
    })
  );
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [atom],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.account-recovery.default',
        namespace: 'support',
        atomIds: [atomId],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const baseSession = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const toCrossRealmMap = vm.runInNewContext('(entries) => new Map(entries)');
  const crossSession = {
    ...baseSession,
    atoms: toCrossRealmMap([...baseSession.atoms.entries()]),
    bundles: toCrossRealmMap([...baseSession.bundles.entries()]),
    projections: toCrossRealmMap([...baseSession.projections.entries()]),
  };
  assert.equal(crossSession.atoms instanceof Map, false);

  let secondVariantAtomIds = [];
  const secondModel = {
    modelId: 'm2',
    async run(input) {
      secondVariantAtomIds = input.selectedAtomIds;
      return { failure: false, outputTokens: 3, latencyMs: 1 };
    },
  };

  const report = await compareReflexVariantsV1(tasks, [
    { id: 'v1', session: crossSession, model: validModel },
    { id: 'v2', session: crossSession, model: secondModel },
  ]);
  assert.equal(report.variants.length, 2);
  assert.equal(secondVariantAtomIds.includes('mutated-by-adapter'), false);
});

test('compareReflexVariantsV1 rejects prototype-stripped Error with spoofed Symbol.toStringTag = Object', async () => {
  const validModel = {
    modelId: 'm1',
    async run() {
      return { failure: false, outputTokens: 4, latencyMs: 1 };
    },
  };
  const tasks = [{ id: 't1', family: 'qa', query: 'refund policy' }];
  const spoofedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      [Symbol.toStringTag]: 'Object',
      id: 't1',
      family: 'qa',
      query: 'q',
    }
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        [{ id: 'v1', model: validModel }],
        spoofedErr
      ),
    /Comparison options must be an object/
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1([spoofedErr], [{ id: 'v1', model: validModel }]),
    /Evaluation tasks require IDs/
  );

  // Plain prototype-stripped Error and custom null-proto tag spoof fail closed without structuredClone.
  const plainStrippedErr = Object.assign(
    Object.setPrototypeOf(new Error('plain-err'), null),
    { alpha: 0.05 }
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        [{ id: 'v1', model: validModel }],
        plainStrippedErr
      ),
    /Comparison options must be an object/
  );
  const protoSpoofedErr = Object.assign(
    Object.setPrototypeOf(
      new Error('proto-spoofed'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    ),
    { alpha: 0.05 }
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(
        tasks,
        [{ id: 'v1', model: validModel }],
        protoSpoofedErr
      ),
    /Comparison options must be an object/
  );

  // Brand checks must never read enumerable getters on plain options (no structuredClone).
  let alphaReads = 0;
  const getterOpts = {};
  Object.defineProperty(getterOpts, 'alpha', {
    enumerable: true,
    get() {
      alphaReads += 1;
      return 0.05;
    },
  });
  await compareReflexVariantsV1(
    tasks,
    [{ id: 'v1', model: validModel }],
    getterOpts
  );
  assert.equal(alphaReads, 1);
});
test('compareReflexVariantsV1 fails closed on Proxy length traps, -0 lengths, huge sparse arrays, stripped exotic objects, and throwing Proxy sessions', async () => {
  const validModel = {
    modelId: 'm1',
    async run() {
      return { failure: false, outputTokens: 2, latencyMs: 1 };
    },
  };
  const validTasks = [{ id: 't1', family: 'qa', query: 'refund policy' }];
  const validVariants = [{ id: 'v1', model: validModel }];

  const throwingLenTasks = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length trap');
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(throwingLenTasks, validVariants),
    /Tasks must be an array/
  );

  const negZeroLenTasks = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(negZeroLenTasks, validVariants),
    /Tasks must be an array/
  );

  const hugeSparseTasks = [];
  hugeSparseTasks[10_000_000] = { id: 't1', family: 'qa', query: 'q' };
  await assert.rejects(
    () => compareReflexVariantsV1(hugeSparseTasks, validVariants),
    /Evaluation tasks require IDs/
  );

  const throwingLenVariants = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('variant length trap');
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => compareReflexVariantsV1(validTasks, throwingLenVariants),
    /At least one evaluation variant is required/
  );

  const throwingSession = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('session trap');
      },
    }
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(validTasks, [
        { id: 'v1', session: throwingSession, model: validModel },
      ]),
    /Evaluation variant session must be a Reflex session/
  );

  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  for (const exotic of [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(1), null),
    strippedRejected,
  ]) {
    await assert.rejects(
      () => compareReflexVariantsV1(validTasks, validVariants, exotic),
      /Comparison options must be an object/
    );
  }

  await assert.rejects(
    () => compareReflexVariantsV1(validTasks, validVariants, { alpha: -0 }),
    /Comparison alpha must be between 0 and 1/
  );
  await assert.rejects(
    () =>
      compareReflexVariantsV1(validTasks, validVariants, { riskCeiling: -0 }),
    /Comparison risk ceiling must be between 0 and 1/
  );
});
