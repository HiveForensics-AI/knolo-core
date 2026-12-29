import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  evaluateReflexPolicyV1,
  openReflexSessionV1,
  REFLEX_SCHEMA_VERSIONS,
} from '../dist/index.js';

function makeSession() {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        key: 'support.recovery',
        type: 'procedure',
        scope: { namespace: 'support' },
        body: { steps: ['Identify the provider.'] },
        requires: [],
        conflicts: [],
        sourceIds: [],
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  return openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxInputTokens: 2048,
  });
}

function makeExoticTargets() {
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedOwnError = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const taggedProtoError = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const taggedPlain = Object.defineProperty({}, Symbol.toStringTag, {
    value: 'Custom',
    configurable: true,
  });
  const inheritedTaggedPlain = Object.create({
    [Symbol.toStringTag]: 'Custom',
  });

  const targets = [
    new Date(),
    new Map([['recovery', 1]]),
    new Set(['recovery']),
    /abc/g,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedOwnError,
    taggedProtoError,
    taggedPlain,
    inheritedTaggedPlain,
    new Int32Array([0]),
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), Object.prototype),
    Object.setPrototypeOf(new Set(), Object.prototype),
    Object.setPrototypeOf(/abc/g, Object.prototype),
    Object.setPrototypeOf(new WeakMap(), Object.prototype),
    Object.setPrototypeOf(new WeakSet(), Object.prototype),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new ArrayBuffer(4), Object.prototype),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), Object.prototype),
    Object.setPrototypeOf(new Uint8Array(4), Object.prototype),
    Object.setPrototypeOf(new Boolean(true), Object.prototype),
    Object.setPrototypeOf(new Number(1), Object.prototype),
    Object.setPrototypeOf(new String('x'), Object.prototype),
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    Object.setPrototypeOf(Object(1n), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
  ];

  if (typeof SharedArrayBuffer === 'function') {
    targets.push(
      Object.setPrototypeOf(new SharedArrayBuffer(4), Object.prototype)
    );
  }

  return targets;
}

test('evaluateReflexPolicyV1 rejects exotic built-ins and prototype-stripped Errors across config, tasks, session, model, and results', async () => {
  const session = await makeSession();
  const validTasks = [
    { id: 't1', family: 'recovery', query: 'recovery provider' },
  ];
  const okModel = {
    modelId: 'm1',
    revision: 'r1',
    async run() {
      return { failure: false, outputTokens: 2, latencyMs: 1 };
    },
  };

  for (const target of makeExoticTargets()) {
    await assert.rejects(
      () => evaluateReflexPolicyV1(session, validTasks, okModel, target),
      /Evaluation config must be an object\./
    );
  }

  for (const target of makeExoticTargets()) {
    await assert.rejects(
      () =>
        evaluateReflexPolicyV1(session, validTasks, okModel, {
          minFamilyCoverage: target,
        }),
      /Evaluation minFamilyCoverage must be an object\./
    );
  }

  for (const target of makeExoticTargets()) {
    const forgedTask = Object.assign(target, {
      id: 't1',
      family: 'recovery',
      query: 'recovery provider',
    });
    await assert.rejects(
      () => evaluateReflexPolicyV1(session, [forgedTask], okModel),
      /Evaluation tasks require IDs and families\./
    );
  }

  for (const target of makeExoticTargets()) {
    const forgedSession = Object.assign(target, {
      config: { tokenizerId: 'tok', maxInputTokens: 10 },
      manifest: { behaviorRoot: 'sha256-' + 'a'.repeat(64) },
    });
    await assert.rejects(
      () => evaluateReflexPolicyV1(forgedSession, validTasks, okModel),
      /Evaluation session is invalid\./
    );
  }

  for (const target of makeExoticTargets()) {
    const forgedModel = Object.assign(target, {
      modelId: 'm1',
      revision: 'r1',
      async run() {
        return { failure: false };
      },
    });
    await assert.rejects(
      () => evaluateReflexPolicyV1(session, validTasks, forgedModel),
      /Evaluation model must provide modelId, revision, and run\./
    );
  }

  for (const target of makeExoticTargets()) {
    const forgedResult = Object.assign(target, { failure: false });
    await assert.rejects(
      () =>
        evaluateReflexPolicyV1(session, validTasks, {
          modelId: 'm1',
          revision: 'r1',
          async run() {
            return forgedResult;
          },
        }),
      /Model result for task t1 must be an object with a boolean failure field\./
    );
  }
});

test('evaluateReflexPolicyV1 accepts null-prototype records and class-instance model adapters', async () => {
  const session = await makeSession();
  const minFamilyCoverage = Object.assign(Object.create(null), {
    recovery: 1,
  });
  const config = Object.assign(Object.create(null), {
    riskCeiling: 0.99,
    minFamilyCoverage,
    datasetSplitDigest: `sha256-${'b'.repeat(64)}`,
  });
  const task = Object.assign(Object.create(null), {
    id: 't1',
    family: 'recovery',
    query: 'recovery provider',
  });

  class ClassModel {
    constructor() {
      this.modelId = 'class-model';
      this.revision = 'r1';
    }
    async run() {
      return Object.assign(Object.create(null), {
        failure: false,
        outputTokens: 4,
        latencyMs: 2,
      });
    }
  }

  const report = await evaluateReflexPolicyV1(
    session,
    [task],
    new ClassModel(),
    config
  );
  assert.equal(report.status, 'certified');
  assert.equal(report.answeredTasks, 1);
  assert.equal(report.failures, 0);
});
