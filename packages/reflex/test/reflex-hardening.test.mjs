import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  buildReflexImageV1,
  buildReflexMRSFrontierV1,
  clopperPearsonUpper,
  evaluateReflexPolicyV1,
  openReflexSessionV1,
  selectReflexContextV1,
  validateReflexOutputV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

const VALID_SPLIT_DIGEST = 'sha256-' + 'a'.repeat(64);

function buildSingleAtomImage({
  atomKey = 'support.recovery',
  bundleOverrides = {},
} = {}) {
  return buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: atomKey,
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['Identify the provider.'] },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: [atomKey],
        triggerAtomKeys: [atomKey],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
        ...bundleOverrides,
      },
    ],
  });
}

test('selectReflexContextV1 does not vacuously activate bundles with empty triggerAtomIds', async () => {
  for (const triggerMode of [undefined, 'all', 'any']) {
    const built = buildSingleAtomImage({
      bundleOverrides: {
        triggerAtomKeys: [],
        ...(triggerMode ? { triggerMode } : {}),
      },
    });
    const session = await openReflexSessionV1(built.image.bytes, {
      namespace: 'support',
    });
    const selection = selectReflexContextV1(
      session,
      'completely unrelated weather query'
    );
    assert.equal(selection.disposition, 'no_applicable_bundle');
    assert.equal(selection.selectedBundleId, null);
    assert.deepEqual(selection.selectedAtomIds, []);
  }
});

test('selectReflexContextV1 fails closed on invalid custom countTokens results and openReflexSessionV1 validates limits and mrs config', async () => {
  const built = buildSingleAtomImage();

  for (const badCount of [
    Number.NaN,
    -1,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1.5,
    '1',
    undefined,
  ]) {
    const session = await openReflexSessionV1(built.image.bytes, {
      namespace: 'support',
      maxInputTokens: 10,
      tokenizerId: 'bad-counter-v1',
      countTokens: () => badCount,
    });
    assert.throws(
      () => selectReflexContextV1(session, 'recovery provider'),
      /countTokens must return a non-negative safe integer/
    );
  }

  await assert.rejects(
    () =>
      openReflexSessionV1(built.image.bytes, {
        namespace: 'support',
        topK: Number.MAX_SAFE_INTEGER + 2,
      }),
    /positive safe integer/
  );
  for (const field of ['maxContextAtoms', 'maxInputTokens']) {
    await assert.rejects(
      () =>
        openReflexSessionV1(built.image.bytes, {
          namespace: 'support',
          [field]: Number.MAX_SAFE_INTEGER + 2,
        }),
      /non-negative safe integer/
    );
  }

  await assert.rejects(
    () =>
      openReflexSessionV1(built.image.bytes, {
        namespace: 'support',
        tokenizerId: '   ',
      }),
    /tokenizerId/
  );

  await assert.rejects(
    () =>
      openReflexSessionV1(built.image.bytes, {
        namespace: 'support',
        availableInputs: 'not-an-array',
      }),
    /availableInputs/
  );

  for (const badMrs of [
    null,
    { successThreshold: Number.NaN, contributionByAtomKey: {} },
    { successThreshold: 1, contributionByAtomKey: {} },
    { successThreshold: 0, contributionByAtomKey: {} },
    {
      successThreshold: 0.7,
      intercept: Number.POSITIVE_INFINITY,
      contributionByAtomKey: {},
    },
    {
      successThreshold: 0.7,
      maxSearchAtoms: 31,
      contributionByAtomKey: {},
    },
    {
      successThreshold: 0.7,
      contributionByAtomKey: { 'support.recovery': Number.NaN },
    },
  ]) {
    await assert.rejects(
      () =>
        openReflexSessionV1(built.image.bytes, {
          namespace: 'support',
          mrs: badMrs,
        }),
      /mrs/i
    );
  }

  // Atom key matching Object.prototype property must not read inherited function.
  const protoAtomImage = buildSingleAtomImage({ atomKey: 'toString' });
  const protoSession = await openReflexSessionV1(protoAtomImage.image.bytes, {
    namespace: 'support',
    mrs: {
      successThreshold: 0.5,
      intercept: 1,
      contributionByAtomKey: {},
    },
  });
  const protoSelection = selectReflexContextV1(protoSession, 'provider');
  assert.equal(protoSelection.disposition, 'ready');
});

test('validateReflexOutputV1 blocks prototype bypasses, rejects non-finite numbers, enforces omitted-type schemas, and fails closed on unsupported keywords', () => {
  const strictSchema = {
    type: 'object',
    required: ['answer'],
    properties: { answer: { type: 'string' } },
    additionalProperties: false,
  };
  const protoPayload = JSON.parse(
    '{"answer":"ok","__proto__":{"admin":true},"constructor":"x","toString":"y","valueOf":1,"hasOwnProperty":true}'
  );
  const protoResult = validateReflexOutputV1(protoPayload, {
    schema: strictSchema,
  });
  assert.equal(protoResult.valid, false);
  for (const key of [
    '__proto__',
    'constructor',
    'toString',
    'valueOf',
    'hasOwnProperty',
  ]) {
    assert.ok(
      protoResult.errors.includes(`$.${key} is not allowed.`),
      `expected error for disallowed prototype key ${key}`
    );
  }

  const requiredProto = validateReflexOutputV1(
    {},
    {
      schema: {
        type: 'object',
        required: ['toString', 'constructor'],
        properties: { valueOf: { type: 'string' } },
      },
    }
  );
  assert.equal(requiredProto.valid, false);
  assert.ok(requiredProto.errors.includes('$.toString is required.'));
  assert.ok(requiredProto.errors.includes('$.constructor is required.'));
  assert.ok(
    !requiredProto.errors.some((error) => error.includes('$.valueOf')),
    'absent optional property matching Object.prototype must not be validated'
  );

  const numberSchema = {
    type: 'object',
    required: ['score'],
    properties: { score: { type: 'number' } },
  };
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    const res = validateReflexOutputV1(
      { score: bad },
      { schema: numberSchema }
    );
    assert.equal(res.valid, false);
    assert.deepEqual(res.errors, ['$.score must be a number.']);
  }
  assert.equal(
    validateReflexOutputV1({ score: 0.5 }, { schema: numberSchema }).valid,
    true
  );

  // Omitted schema.type must still enforce object and array constraints.
  assert.equal(
    validateReflexOutputV1({}, { schema: { required: ['answer'] } }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(
      { answer: 'ok', extra: 1 },
      {
        schema: {
          properties: { answer: { type: 'string' } },
          additionalProperties: false,
        },
      }
    ).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1([1, 'bad'], {
      schema: { items: { type: 'number' } },
    }).valid,
    false
  );

  // Direct validateReflexOutputV1 must fail closed on unsupported schema keywords or invalid types.
  assert.throws(
    () =>
      validateReflexOutputV1(
        { answer: 'ok' },
        { schema: { type: 'object', pattern: '^ok$' } }
      ),
    /Unsupported Reflex output schema keyword/
  );
  assert.throws(
    () => validateReflexOutputV1(() => {}, { schema: { type: 'function' } }),
    /Invalid Reflex output schema type/
  );
});

test('verifyReflexSelectionReceiptV1 rejects toJSON/extra-field spoofing, accepts key-reordered receipts, and validates deprecated overload inputs', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const selection = selectReflexContextV1(session, 'recovery provider');
  assert.equal(selection.disposition, 'ready');

  const forgedWithToJson = {
    ...selection.receipt,
    disposition: 'budget_exceeded',
    selectedBundleId: 'forged.bundle',
    selectedAtomIds: ['sha256-' + 'f'.repeat(64)],
    toJSON() {
      return selection.receipt;
    },
  };
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        forgedWithToJson,
        'recovery provider'
      ),
    /replay mismatch/
  );

  const forgedExtraUndefined = {
    ...selection.receipt,
    extra: undefined,
  };
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        forgedExtraUndefined,
        'recovery provider'
      ),
    /replay mismatch/
  );

  // Reordered own keys represent the same valid receipt and must verify.
  const reordered = Object.fromEntries(
    Object.entries(selection.receipt).reverse()
  );
  assert.doesNotThrow(() =>
    verifyReflexSelectionReceiptV1(session, reordered, 'recovery provider')
  );

  // Deprecated overload validates inputs strictly and does not misclassify spoofed receipt as session.
  assert.throws(
    () => verifyReflexSelectionReceiptV1(null, 'recovery provider', ''),
    /Unsupported Reflex receipt schema/
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(selection.receipt, 123, selection.context),
    /query must be a string/
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        selection.receipt,
        'recovery provider',
        undefined
      ),
    /context must be a string/
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        {
          ...selection.receipt,
          lexicalPack: {},
          manifest: {},
          reader: {},
        },
        'recovery provider',
        'wrong-context'
      ),
    /context digest mismatch/
  );
});

test('evaluateReflexPolicyV1 isolates prototype-named families without polluting Object.prototype', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const protoObj = Object.prototype;
  try {
    const report = await evaluateReflexPolicyV1(
      session,
      [
        { id: '1', family: '__proto__', query: 'recovery provider' },
        { id: '2', family: 'toString', query: 'recovery provider' },
        { id: '3', family: 'constructor', query: 'recovery provider' },
      ],
      {
        modelId: 'test-model',
        revision: 'v1',
        run: async () => ({ failure: false, outputTokens: 2, latencyMs: 5 }),
      },
      {
        riskCeiling: 0.9,
        datasetSplitDigest: VALID_SPLIT_DIGEST,
        minFamilyCoverage: JSON.parse(
          '{"__proto__":1,"toString":1,"constructor":1}'
        ),
      }
    );
    assert.equal(Object.hasOwn(protoObj, 'total'), false);
    assert.equal(Object.hasOwn(protoObj, 'answered'), false);
    assert.equal(Object.hasOwn(Object.prototype.toString, 'total'), false);
    assert.equal(Object.hasOwn(report.byFamily, '__proto__'), true);
    assert.equal(report.byFamily['__proto__'].answered, 1);
    assert.equal(report.byFamily.toString.answered, 1);
    assert.equal(report.byFamily.constructor.answered, 1);
    assert.equal(report.status, 'certified');
    assert.match(report.profile.profileDigest, /^sha256-[0-9a-f]{64}$/);

    // Missing prototype-named required family must not certify.
    const uncertified = await evaluateReflexPolicyV1(
      session,
      [{ id: '1', family: 'recovery', query: 'recovery provider' }],
      {
        modelId: 'test-model',
        revision: 'v1',
        run: async () => ({ failure: false }),
      },
      {
        riskCeiling: 0.99,
        datasetSplitDigest: VALID_SPLIT_DIGEST,
        minFamilyCoverage: { toString: 0 },
      }
    );
    assert.equal(uncertified.status, 'uncertified');
  } finally {
    delete protoObj.total;
    delete protoObj.answered;
    delete protoObj.failures;
    delete protoObj.coverage;
    delete Object.prototype.toString.total;
    delete Object.prototype.toString.answered;
    delete Object.prototype.toString.failures;
    delete Object.prototype.toString.coverage;
    delete Object.prototype.constructor.total;
    delete Object.prototype.constructor.answered;
    delete Object.prototype.constructor.failures;
    delete Object.prototype.constructor.coverage;
  }
});

test('evaluateReflexPolicyV1 fails closed on malformed adapter results, coerced config types, and unsafe clopperPearsonUpper counts', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const tasks = [{ id: '1', family: 'recovery', query: 'recovery provider' }];

  for (const badResult of [
    null,
    {},
    { failure: 'false' },
    { failure: false, policyViolation: 'false' },
    { failure: false, outputTokens: -1 },
    { failure: false, outputTokens: Number.NaN },
    { failure: false, outputTokens: 1.5 },
    { failure: false, latencyMs: -5 },
    { failure: false, latencyMs: Number.POSITIVE_INFINITY },
    { failure: false, latencyMs: Number.NaN },
  ]) {
    await assert.rejects(
      () =>
        evaluateReflexPolicyV1(
          session,
          tasks,
          {
            modelId: 'test-model',
            revision: 'v1',
            run: async () => badResult,
          },
          { riskCeiling: 0.99, datasetSplitDigest: VALID_SPLIT_DIGEST }
        ),
      /Evaluation model/
    );
  }

  for (const badConfig of [
    null,
    { alpha: '0.05' },
    { riskCeiling: '0.5' },
    { minCoverage: null },
    { minCoverage: false },
    { minFamilyCoverage: null },
    { minFamilyCoverage: { recovery: null } },
    { datasetSplitDigest: { toString: () => VALID_SPLIT_DIGEST } },
    { policyId: '   ' },
  ]) {
    await assert.rejects(() =>
      evaluateReflexPolicyV1(
        session,
        tasks,
        {
          modelId: 'test-model',
          revision: 'v1',
          run: async () => ({ failure: false }),
        },
        badConfig
      )
    );
  }

  await assert.rejects(() =>
    evaluateReflexPolicyV1(
      session,
      tasks,
      { modelId: '   ', revision: 'v1', run: async () => ({ failure: false }) },
      {}
    )
  );

  assert.throws(
    () => clopperPearsonUpper(0, Number.MAX_SAFE_INTEGER + 2, 0.05),
    /Invalid binomial counts/
  );
  assert.throws(
    () => clopperPearsonUpper(0, 10, '0.05'),
    /Alpha must be between 0 and 1/
  );
});

test('validateReflexOutputV1 supports structural const/enum and rejects sparse arrays, non-plain objects, inherited schema keywords, and cyclic schemas', () => {
  assert.deepEqual(
    validateReflexOutputV1(
      { b: [2, 3], a: 1 },
      { schema: { const: { a: 1, b: [2, 3] } } }
    ),
    { valid: true, errors: [] }
  );
  assert.deepEqual(
    validateReflexOutputV1([1, 2], {
      schema: { enum: [[1, 2], { ok: true }] },
    }),
    { valid: true, errors: [] }
  );
  assert.equal(
    validateReflexOutputV1(-0, { schema: { const: 0 } }).valid,
    true
  );
  assert.equal(
    validateReflexOutputV1(Number.NaN, { schema: { const: Number.NaN } }).valid,
    false
  );

  // Sparse array holes must not bypass items validation.
  const sparse = [];
  sparse[2] = 'ok';
  const sparseResult = validateReflexOutputV1(sparse, {
    schema: { type: 'array', items: { type: 'string' } },
  });
  assert.equal(sparseResult.valid, false);
  assert.deepEqual(sparseResult.errors, [
    '$[0] must be a string.',
    '$[1] must be a string.',
  ]);

  // Non-plain JS built-ins must not satisfy JSON object schemas.
  for (const exotic of [
    new Date(),
    new Map([['a', 1]]),
    new Uint8Array([1, 2]),
    /abc/,
  ]) {
    const res = validateReflexOutputV1(exotic, {
      schema: { type: 'object', additionalProperties: false },
    });
    assert.equal(res.valid, false);
  }

  // Inherited schema keywords and sparse required arrays must fail closed.
  assert.throws(
    () =>
      validateReflexOutputV1(123, {
        schema: Object.create({ type: 'string' }),
      }),
    /Invalid Reflex output schema/
  );
  const sparseRequired = [];
  sparseRequired[1] = 'answer';
  assert.throws(
    () =>
      validateReflexOutputV1(
        { answer: 'ok' },
        { schema: { type: 'object', required: sparseRequired } }
      ),
    /Invalid Reflex output schema required fields/
  );

  // Cyclic schemas fail with a bounded validation error instead of stack overflow.
  const cyclic = { type: 'object' };
  cyclic.properties = { self: cyclic };
  assert.throws(
    () => validateReflexOutputV1({}, { schema: cyclic }),
    /cycle|maximum depth/i
  );

  // Acyclic shared DAG sub-schemas remain valid.
  const sharedString = { type: 'string' };
  assert.equal(
    validateReflexOutputV1(
      { first: 'a', second: 'b' },
      {
        schema: {
          type: 'object',
          properties: { first: sharedString, second: sharedString },
        },
      }
    ).valid,
    true
  );
});

test('verifyReflexSelectionReceiptV1 blocks non-enumerable/prototype toJSON, TOCTOU getters, array spoofing, and Object.create receipts', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const selection = selectReflexContextV1(session, 'recovery provider');
  assert.equal(selection.disposition, 'ready');

  const nonEnumToJson = { ...selection.receipt };
  Object.defineProperty(nonEnumToJson, 'toJSON', {
    value: () => ({ ...selection.receipt, disposition: 'budget_exceeded' }),
    enumerable: false,
  });
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        nonEnumToJson,
        'recovery provider'
      ),
    /replay mismatch/
  );

  const protoToJson = Object.assign(
    Object.create({
      toJSON() {
        return { ...selection.receipt, disposition: 'budget_exceeded' };
      },
    }),
    selection.receipt
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(session, protoToJson, 'recovery provider'),
    /replay mismatch/
  );

  let reads = 0;
  const getterReceipt = { ...selection.receipt };
  Object.defineProperty(getterReceipt, 'disposition', {
    enumerable: true,
    get() {
      return reads++ === 0 ? 'ready' : 'budget_exceeded';
    },
  });
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        getterReceipt,
        'recovery provider'
      ),
    /replay mismatch/
  );

  const spoofedAtoms = selection.receipt.selectedAtomIds.slice();
  Object.defineProperty(spoofedAtoms, 'toJSON', {
    value: () => ['sha256-' + 'f'.repeat(64)],
    enumerable: false,
  });
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        { ...selection.receipt, selectedAtomIds: spoofedAtoms },
        'recovery provider'
      ),
    /replay mismatch/
  );

  // Deprecated overload must reject inherited-only prototype receipts.
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        Object.create(selection.receipt),
        'recovery provider',
        selection.context
      ),
    /Unsupported Reflex receipt schema/
  );

  // Null-prototype plain copies of valid receipts must still verify.
  const nullProtoCopy = Object.assign(Object.create(null), selection.receipt);
  assert.doesNotThrow(() =>
    verifyReflexSelectionReceiptV1(session, nullProtoCopy, 'recovery provider')
  );
});

test('openReflexSessionV1 validates topK/scope/immutability and selectReflexContextV1 handles MRS external conflicts and optional closures', async () => {
  const built = buildSingleAtomImage();

  await assert.rejects(
    () =>
      openReflexSessionV1(built.image.bytes, {
        namespace: 'support',
        topK: 0,
      }),
    /topK must be a positive safe integer/
  );
  for (const badScope of [
    { productVersion: 123 },
    { productVersion: '   ' },
    { locale: '' },
    { locale: null },
  ]) {
    await assert.rejects(
      () =>
        openReflexSessionV1(built.image.bytes, {
          namespace: 'support',
          ...badScope,
        }),
      /productVersion|locale/
    );
  }

  const sparseInputs = [];
  sparseInputs[1] = 'email';
  await assert.rejects(
    () =>
      openReflexSessionV1(built.image.bytes, {
        namespace: 'support',
        availableInputs: sparseInputs,
      }),
    /availableInputs/
  );

  // Normalize -0 and isolate caller-owned arrays/objects from post-open mutation.
  const callerInputs = ['email'];
  const callerMrs = {
    successThreshold: 0.5,
    intercept: -0,
    maxSearchAtoms: -0,
    contributionByAtomKey: { 'support.recovery': -0 },
  };
  const normSession = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxContextAtoms: -0,
    maxInputTokens: -0,
    availableInputs: callerInputs,
    mrs: callerMrs,
  });
  assert.equal(Object.is(normSession.config.maxContextAtoms, 0), true);
  assert.equal(Object.is(normSession.config.maxInputTokens, 0), true);
  assert.equal(Object.is(normSession.config.mrs.intercept, 0), true);
  assert.equal(Object.is(normSession.config.mrs.maxSearchAtoms, 0), true);
  assert.equal(
    Object.is(
      normSession.config.mrs.contributionByAtomKey['support.recovery'],
      0
    ),
    true
  );
  callerInputs.push('mutated');
  callerMrs.successThreshold = Number.NaN;
  callerMrs.contributionByAtomKey['support.recovery'] =
    Number.POSITIVE_INFINITY;
  assert.deepEqual(normSession.config.availableInputs, ['email']);
  assert.equal(normSession.config.mrs.successThreshold, 0.5);
  assert.equal(
    normSession.config.mrs.contributionByAtomKey['support.recovery'],
    0
  );

  // MRS must ignore conflicts targeting atoms outside the bundle's candidate pool
  // and include transitive applicable dependencies of optional atoms.
  const mrsImage = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'intent',
        key: 'support.recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { phrase: 'recovery' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.opt',
        scope: { namespace: 'support' },
        requires: ['support.dep'],
        conflicts: ['support.unrelated'],
        sourceIds: [],
        body: { detail: 'optional detail' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.dep',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { detail: 'transitive dependency' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.unrelated',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { detail: 'unrelated atom in same namespace' },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        triggerAtomKeys: ['support.recovery'],
        optionalAtomKeys: ['support.opt'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const mrsSession = await openReflexSessionV1(mrsImage.image.bytes, {
    namespace: 'support',
    mrs: {
      successThreshold: 0.7,
      contributionByAtomKey: {
        'support.recovery': 1,
        'support.opt': 0,
        'support.dep': 0,
      },
    },
  });
  const mrsSelection = selectReflexContextV1(mrsSession, 'recovery');
  assert.equal(mrsSelection.disposition, 'ready');
  assert.equal(mrsSelection.selectedAtomIds.length, 1);

  // Optional atom with an inapplicable transitive dependency must be skipped
  // instead of aborting the bundle as conflict_detected.
  const scopedOptionalImage = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'intent',
        key: 'support.recovery',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { phrase: 'recovery' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.opt',
        scope: { namespace: 'support' },
        requires: ['support.ja-dep'],
        conflicts: [],
        sourceIds: [],
        body: { detail: 'recovery optional' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.ja-dep',
        scope: { namespace: 'support', locale: 'ja-JP' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { detail: 'japanese only' },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        triggerAtomKeys: ['support.recovery'],
        optionalAtomKeys: ['support.opt'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const enSession = await openReflexSessionV1(scopedOptionalImage.image.bytes, {
    namespace: 'support',
    locale: 'en-US',
  });
  const enSelection = selectReflexContextV1(enSession, 'recovery optional');
  assert.equal(enSelection.disposition, 'ready');
  assert.equal(enSelection.selectedAtomIds.length, 1);

  const enMrsSession = await openReflexSessionV1(
    scopedOptionalImage.image.bytes,
    {
      namespace: 'support',
      locale: 'en-US',
      mrs: {
        successThreshold: 0.7,
        contributionByAtomKey: { 'support.recovery': 1, 'support.opt': 2 },
      },
    }
  );
  const enMrsSelection = selectReflexContextV1(
    enMrsSession,
    'recovery optional'
  );
  assert.equal(enMrsSelection.disposition, 'ready');
  assert.equal(enMrsSelection.selectedAtomIds.length, 1);
});

test('evaluateReflexPolicyV1 guards safe-integer overflow, -0 normalization, sparse tasks/session, and accurate large-trial clopperPearsonUpper', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const twoTasks = [
    { id: '1', family: 'recovery', query: 'recovery provider' },
    { id: '2', family: 'recovery', query: 'recovery provider' },
  ];

  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        session,
        twoTasks,
        {
          modelId: 'test-model',
          revision: 'v1',
          run: async () => ({
            failure: false,
            outputTokens: Number.MAX_SAFE_INTEGER,
            latencyMs: 1,
          }),
        },
        { riskCeiling: 0.99, datasetSplitDigest: VALID_SPLIT_DIGEST }
      ),
    /totalOutputTokens exceeds safe integer range/
  );

  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        session,
        twoTasks.slice(0, 1),
        {
          modelId: 'test-model',
          revision: 'v1',
          run: async () => ({
            failure: false,
            outputTokens: 1,
            latencyMs: 1e12,
          }),
        },
        { riskCeiling: 0.99, datasetSplitDigest: VALID_SPLIT_DIGEST }
      ),
    /Evaluation model latencyMs/
  );

  const sparseTasks = [];
  sparseTasks[1] = twoTasks[0];
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        session,
        sparseTasks,
        {
          modelId: 'test-model',
          revision: 'v1',
          run: async () => ({ failure: false }),
        },
        {}
      ),
    /Evaluation tasks/
  );

  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        null,
        [],
        {
          modelId: 'test-model',
          revision: 'v1',
          run: async () => ({ failure: false }),
        },
        {}
      ),
    /Invalid Reflex session/
  );

  const normalized = await evaluateReflexPolicyV1(
    session,
    twoTasks.slice(0, 1),
    {
      modelId: 'test-model',
      revision: 'v1',
      run: async () => ({ failure: false, outputTokens: -0, latencyMs: -0 }),
    },
    {
      minCoverage: -0,
      minFamilyCoverage: { recovery: -0 },
      riskCeiling: 0.99,
      datasetSplitDigest: VALID_SPLIT_DIGEST,
    }
  );
  assert.equal(Object.is(normalized.minCoverage, 0), true);
  assert.equal(Object.is(normalized.minFamilyCoverage.recovery, 0), true);
  assert.equal(Object.is(normalized.totalOutputTokens, 0), true);
  assert.equal(Object.is(normalized.meanLatencyMs, 0), true);

  // Large-trial Clopper-Pearson bounds must not collapse below empirical rate or to zero.
  const largeHalf = clopperPearsonUpper(50_000_000, 100_000_000, 0.05);
  assert.equal(
    largeHalf > 0.5 && largeHalf < 0.501,
    true,
    `expected large-trial upper bound strictly above 0.5, got ${largeHalf}`
  );
  const hugeZero = clopperPearsonUpper(0, 5_000_000_000_000_000, 0.9);
  assert.equal(
    hugeZero > 0 && hugeZero < 1e-15,
    true,
    `expected positive upper bound for zero failures, got ${hugeZero}`
  );
});

test('validateReflexOutputV1 resists Object.prototype pollution, schema getter TOCTOU, and exponential DAG DoS', () => {
  const proto = Object.prototype;
  try {
    proto.properties = { injected: { type: 'number' } };
    proto.items = { type: 'boolean' };
    proto.additionalProperties = false;
    proto.required = ['injected'];
    proto.type = 'number';
    proto.enum = ['polluted'];
    proto.const = 'polluted';
    proto.schema = { type: 'number' };
    proto.requiredFields = ['injected'];

    assert.deepEqual(
      validateReflexOutputV1(
        { answer: 'ok' },
        {
          schema: {
            type: 'object',
            properties: { answer: { type: 'string' } },
          },
        }
      ),
      { valid: true, errors: [] }
    );
    assert.deepEqual(
      validateReflexOutputV1({ answer: 'ok' }, { requiredFields: ['answer'] }),
      { valid: true, errors: [] }
    );
    assert.deepEqual(validateReflexOutputV1({ answer: 'ok' }), {
      valid: true,
      errors: [],
    });
  } finally {
    delete proto.properties;
    delete proto.items;
    delete proto.additionalProperties;
    delete proto.required;
    delete proto.type;
    delete proto.enum;
    delete proto.const;
    delete proto.schema;
    delete proto.requiredFields;
  }

  // options.schema and options.requiredFields are snapshotted once.
  let schemaReads = 0;
  const optionsWithSchemaGetter = {
    get schema() {
      schemaReads++;
      return schemaReads === 1
        ? {
            type: 'object',
            required: ['answer'],
            additionalProperties: false,
            properties: { answer: { type: 'string' } },
          }
        : { type: 'object' };
    },
  };
  assert.equal(
    validateReflexOutputV1({ answer: 'ok', extra: 1 }, optionsWithSchemaGetter)
      .valid,
    false
  );
  assert.equal(schemaReads, 1);

  let reqReads = 0;
  const optionsWithRequiredGetter = {
    get requiredFields() {
      reqReads++;
      return reqReads === 1 ? ['answer'] : [];
    },
  };
  assert.equal(
    validateReflexOutputV1({}, optionsWithRequiredGetter).valid,
    false
  );
  assert.equal(reqReads, 1);

  // Accessor getters on schemas, properties, required, enum, or const fail closed without invocation.
  let invoked = false;
  const getterSchema = { type: 'object' };
  Object.defineProperty(getterSchema, 'additionalProperties', {
    enumerable: true,
    get() {
      invoked = true;
      return true;
    },
  });
  assert.throws(
    () => validateReflexOutputV1({}, { schema: getterSchema }),
    /Invalid Reflex output schema/
  );
  assert.equal(invoked, false);

  const getterProps = {};
  Object.defineProperty(getterProps, 'answer', {
    enumerable: true,
    get() {
      invoked = true;
      return { type: 'string' };
    },
  });
  assert.throws(
    () =>
      validateReflexOutputV1(
        { answer: 'ok' },
        { schema: { type: 'object', properties: getterProps } }
      ),
    /Invalid Reflex output property schema/
  );
  assert.equal(invoked, false);

  const getterRequired = [];
  Object.defineProperty(getterRequired, 0, {
    enumerable: true,
    get() {
      invoked = true;
      return 'answer';
    },
  });
  assert.throws(
    () =>
      validateReflexOutputV1(
        { answer: 'ok' },
        { schema: { type: 'object', required: getterRequired } }
      ),
    /Invalid Reflex output schema required fields/
  );
  assert.equal(invoked, false);

  // Depth-35 binary DAG schema ("Billion Laughs") fails closed within node budget.
  let dagSchema = { type: 'object', properties: {} };
  for (let i = 0; i < 35; i++) {
    dagSchema = { type: 'object', properties: { a: dagSchema, b: dagSchema } };
  }
  const t0 = performance.now();
  assert.throws(
    () => validateReflexOutputV1({}, { schema: dagSchema }),
    /maximum depth, size, or contains a cycle/i
  );
  assert.equal(performance.now() - t0 < 2000, true);

  let dagConst = { x: 1 };
  for (let i = 0; i < 35; i++) {
    dagConst = { a: dagConst, b: dagConst };
  }
  assert.throws(
    () => validateReflexOutputV1({}, { schema: { const: dagConst } }),
    /maximum depth, size, or contains a cycle/i
  );

  // Exponential DAG output hits validation step cap cleanly without hanging.
  let nestedArrSchema = { type: 'number' };
  let dagOutput = 1;
  for (let i = 0; i < 20; i++) {
    nestedArrSchema = { type: 'array', items: nestedArrSchema };
    dagOutput = [dagOutput, dagOutput];
  }
  const dagOutRes = validateReflexOutputV1(dagOutput, {
    schema: nestedArrSchema,
  });
  assert.equal(dagOutRes.valid, false);
  assert.ok(
    dagOutRes.errors.some((error) =>
      error.includes('exceeds maximum validation complexity')
    )
  );
});

test('validateReflexOutputV1 rejects prototype-reassigned built-ins, non-enumerable/getter properties, hidden toJSON, and Symbol keys', () => {
  const exoticInstances = [
    new Date(),
    /abc/,
    new Map([['a', 1]]),
    new Set([1]),
    new WeakMap(),
    new WeakSet(),
    new Uint8Array([1, 2]),
    new DataView(new ArrayBuffer(4)),
    new ArrayBuffer(4),
    new Number(1),
    new String('a'),
    new Boolean(true),
    Object(Symbol('s')),
    Object(1n),
    new Error('boom'),
  ];
  if (typeof SharedArrayBuffer === 'function') {
    exoticInstances.push(new SharedArrayBuffer(4));
  }
  for (const instance of exoticInstances) {
    Object.setPrototypeOf(instance, Object.prototype);
    assert.equal(
      validateReflexOutputV1(instance, { schema: { type: 'object' } }).valid,
      false,
      `expected prototype-reassigned built-in to fail object schema`
    );
    Object.defineProperty(instance, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    assert.equal(
      validateReflexOutputV1(instance, { schema: { type: 'object' } }).valid,
      false,
      `expected toStringTag-spoofed built-in to fail object schema`
    );
    Object.setPrototypeOf(instance, null);
    assert.equal(
      validateReflexOutputV1(instance, { schema: { type: 'object' } }).valid,
      false,
      `expected null-prototype built-in to fail object schema`
    );
  }

  // Non-enumerable required/optional properties and getters must not pass.
  const nonEnumAnswer = {};
  Object.defineProperty(nonEnumAnswer, 'answer', {
    value: 'ok',
    enumerable: false,
  });
  assert.equal(
    validateReflexOutputV1(nonEnumAnswer, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
      },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(nonEnumAnswer, {
      schema: {
        type: 'object',
        properties: { answer: { type: 'string' } },
      },
    }).valid,
    false
  );

  let outputGetterCalled = false;
  const getterOutput = {};
  Object.defineProperty(getterOutput, 'answer', {
    enumerable: true,
    get() {
      outputGetterCalled = true;
      return 'ok';
    },
  });
  assert.equal(
    validateReflexOutputV1(getterOutput, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
      },
    }).valid,
    false
  );
  assert.equal(outputGetterCalled, false);

  // Non-enumerable toJSON and Symbol own keys are rejected with or without additionalProperties: false.
  const hiddenToJson = { answer: 'ok' };
  Object.defineProperty(hiddenToJson, 'toJSON', {
    value: () => ({ answer: 'forged' }),
    enumerable: false,
  });
  assert.equal(
    validateReflexOutputV1(hiddenToJson, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
        additionalProperties: false,
      },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(hiddenToJson, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
      },
    }).valid,
    false
  );

  const withSymbol = { answer: 'ok', [Symbol('hidden')]: 'x' };
  assert.equal(
    validateReflexOutputV1(withSymbol, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
        additionalProperties: false,
      },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(withSymbol, {
      schema: {
        type: 'object',
        required: ['answer'],
        properties: { answer: { type: 'string' } },
      },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(hiddenToJson, {
      schema: { const: { answer: 'ok' } },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(withSymbol, {
      schema: { const: { answer: 'ok' } },
    }).valid,
    false
  );

  // Revoked Proxy output fails closed cleanly as invalid output rather than throwing TypeError.
  const { proxy: revokedOutput, revoke } = Proxy.revocable(
    { answer: 'ok' },
    {}
  );
  revoke();
  assert.equal(
    validateReflexOutputV1(revokedOutput, { schema: { type: 'object' } }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(revokedOutput, { schema: { type: 'array' } }).valid,
    false
  );
});

test('runtime and evaluation reject lone UTF-16 surrogates to prevent commitment collisions while preserving valid surrogate pairs', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const validSelection = selectReflexContextV1(session, 'recovery 🚀 provider');
  assert.equal(validSelection.disposition, 'ready');
  assert.doesNotThrow(() =>
    verifyReflexSelectionReceiptV1(
      session,
      validSelection.receipt,
      'recovery 🚀 provider'
    )
  );

  for (const lone of ['\uD800', '\uD801', '\uDC00', '\uDFFF', 'ok\uD800x']) {
    assert.throws(
      () => selectReflexContextV1(session, `recovery ${lone}`),
      /well-formed UTF-16/
    );
    assert.throws(
      () =>
        verifyReflexSelectionReceiptV1(
          session,
          validSelection.receipt,
          `recovery ${lone}`
        ),
      /well-formed UTF-16/
    );
    assert.throws(
      () =>
        verifyReflexSelectionReceiptV1(
          validSelection.receipt,
          `recovery ${lone}`,
          validSelection.context
        ),
      /well-formed UTF-16/
    );
    assert.throws(
      () =>
        verifyReflexSelectionReceiptV1(
          validSelection.receipt,
          'recovery 🚀 provider',
          `ctx ${lone}`
        ),
      /well-formed UTF-16/
    );
  }

  for (const badConfig of [
    { namespace: 'support\uD800' },
    { namespace: 'support', productVersion: '1.0\uD800' },
    { namespace: 'support', locale: 'en-\uDC00' },
    { namespace: 'support', tokenizerId: 'tok-\uD801' },
    { namespace: 'support', availableInputs: ['ok', 'bad\uD800'] },
    {
      namespace: 'support',
      mrs: {
        successThreshold: 0.5,
        contributionByAtomKey: { 'bad\uD800': 1 },
      },
    },
  ]) {
    await assert.rejects(
      () => openReflexSessionV1(built.image.bytes, badConfig),
      /well-formed UTF-16/
    );
  }

  const baseTasks = [
    { id: '1', family: 'recovery', query: 'recovery provider' },
  ];
  const baseModel = {
    modelId: 'test-model',
    revision: 'v1',
    run: async () => ({ failure: false }),
  };
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        session,
        baseTasks,
        { ...baseModel, modelId: 'model-\uD800' },
        {}
      ),
    /well-formed UTF-16/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        session,
        baseTasks,
        { ...baseModel, revision: 'rev-\uD801' },
        {}
      ),
    /well-formed UTF-16/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(session, baseTasks, baseModel, {
        policyId: 'pol-\uDC00',
      }),
    /well-formed UTF-16/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(session, baseTasks, baseModel, {
        minFamilyCoverage: { 'fam-\uD800': 1 },
      }),
    /well-formed UTF-16/
  );
  for (const badTask of [
    { id: 't-\uD800', family: 'recovery', query: 'recovery provider' },
    { id: '1', family: 'fam-\uD801', query: 'recovery provider' },
    { id: '1', family: 'recovery', query: 'recovery \uDC00' },
  ]) {
    await assert.rejects(
      () => evaluateReflexPolicyV1(session, [badTask], baseModel, {}),
      /well-formed UTF-16/
    );
  }
});

test('verifyReflexSelectionReceiptV1 fails closed on throwing, revoked, and get-trap forged Proxies as well as prototype-reassigned built-ins', async () => {
  const built = buildSingleAtomImage();
  const session = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });
  const selection = selectReflexContextV1(session, 'recovery provider');
  assert.equal(selection.disposition, 'ready');

  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('custom proxy boom');
      },
      ownKeys() {
        throw new Error('custom proxy boom');
      },
      get() {
        throw new Error('custom proxy boom');
      },
    }
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        throwingProxy,
        'recovery provider'
      ),
    /replay mismatch/
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        throwingProxy,
        'recovery provider',
        selection.context
      ),
    /Unsupported Reflex receipt schema/
  );

  const { proxy: revokedReceipt, revoke } = Proxy.revocable(
    { ...selection.receipt },
    {}
  );
  revoke();
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        revokedReceipt,
        'recovery provider'
      ),
    /replay mismatch/
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        revokedReceipt,
        'recovery provider',
        selection.context
      ),
    /Unsupported Reflex receipt schema/
  );

  // Proxy whose get trap lies relative to getOwnPropertyDescriptor.
  const lyingReceiptProxy = new Proxy(
    { ...selection.receipt },
    {
      get(target, prop, receiver) {
        if (prop === 'disposition') return 'budget_exceeded';
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        lyingReceiptProxy,
        'recovery provider'
      ),
    /replay mismatch/
  );

  const lyingDeprecatedProxy = new Proxy(
    { ...selection.receipt },
    {
      get(target, prop, receiver) {
        if (prop === 'queryCommitment') return 'sha256-' + '0'.repeat(64);
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        lyingDeprecatedProxy,
        'recovery provider',
        selection.context
      ),
    /query commitment mismatch/
  );

  // Proxy on selectedAtomIds array whose get trap returns a forged atom ID.
  const lyingArrayProxy = new Proxy(selection.receipt.selectedAtomIds.slice(), {
    get(target, prop, receiver) {
      if (prop === '0') return 'sha256-' + 'f'.repeat(64);
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(
        session,
        { ...selection.receipt, selectedAtomIds: lyingArrayProxy },
        'recovery provider'
      ),
    /replay mismatch/
  );

  // Prototype-reassigned Date holding receipt properties must still be rejected.
  const dateReceipt = Object.assign(new Date(), selection.receipt);
  Object.setPrototypeOf(dateReceipt, Object.prototype);
  assert.throws(
    () =>
      verifyReflexSelectionReceiptV1(session, dateReceipt, 'recovery provider'),
    /replay mismatch/
  );
});

test('openReflexSessionV1 snapshots config getters once and deeply isolates mrsFrontier from post-open mutation', async () => {
  const atoms = [
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'intent',
      key: 'support.recovery',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { phrase: 'recovery' },
    },
    {
      schema: 'knolo.reflex.atom/v1',
      type: 'fact',
      key: 'support.extra',
      scope: { namespace: 'support' },
      requires: [],
      conflicts: [],
      sourceIds: [],
      body: { detail: 'optional' },
    },
  ];
  const atomIds = atoms.map((atom) =>
    digestDomain(
      'object',
      canonicalCbor({
        kind: 'metadata',
        bytes: canonicalCbor(atom),
        meta: {
          reflex_namespace: 'support',
          reflex_role: 'atom',
          reflex_schema: 'knolo.reflex.atom/v1',
          reflex_type: atom.type,
        },
      })
    )
  );
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms,
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        triggerAtomKeys: ['support.recovery'],
        optionalAtomKeys: ['support.extra'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const mrs = {
    successThreshold: 0.7,
    contributionByAtomKey: { 'support.recovery': 1, 'support.extra': 0 },
  };
  const frontier = buildReflexMRSFrontierV1({
    atoms: atomIds.map((id, index) => ({
      id,
      tokenCost: 1,
      contribution: index === 0 ? 1 : 0,
    })),
    requiredAtomIds: [atomIds[0]],
    intercept: 0,
    successThreshold: mrs.successThreshold,
    maxTokenCost: 512,
    maxSearchAtoms: 20,
  });

  let nsReads = 0;
  let inputsReads = 0;
  let itemReads = 0;
  let mrsReads = 0;
  let frontierReads = 0;
  const getterInputs = [];
  Object.defineProperty(getterInputs, 0, {
    enumerable: true,
    configurable: true,
    get() {
      itemReads++;
      return itemReads === 1 ? 'email' : 123;
    },
  });
  const configWithGetters = {
    get namespace() {
      nsReads++;
      return nsReads === 1 ? 'support' : 'evil';
    },
    get availableInputs() {
      inputsReads++;
      return inputsReads === 1 ? getterInputs : 'invalid';
    },
    tokenizerId: 'fixed-v1',
    countTokens: () => 1,
    get mrs() {
      mrsReads++;
      return mrsReads === 1 ? mrs : null;
    },
    get mrsFrontier() {
      frontierReads++;
      return frontierReads === 1 ? frontier : null;
    },
  };

  const session = await openReflexSessionV1(
    built.image.bytes,
    configWithGetters
  );
  assert.equal(nsReads, 1);
  assert.equal(inputsReads, 1);
  assert.equal(itemReads, 1);
  assert.equal(mrsReads, 1);
  assert.equal(frontierReads, 1);
  assert.deepEqual(session.config.availableInputs, ['email']);

  // Mutate every layer of caller's frontier after opening the session.
  const originalDigest = frontier.frontierDigest;
  frontier.candidateAtomIds.push('sha256-' + 'f'.repeat(64));
  frontier.requiredAtomIds.pop();
  frontier.entries[0].selectedAtomIds.push(atomIds[1]);
  frontier.entries[0].tokenCost = 9999;
  frontier.entries.push({
    selectedAtomIds: [],
    tokenCost: 0,
    predictedSuccess: 1,
  });
  frontier.frontierDigest = 'sha256-' + '0'.repeat(64);
  frontier.problemDigest = 'sha256-' + '0'.repeat(64);

  const selection = selectReflexContextV1(session, 'recovery');
  assert.equal(selection.disposition, 'ready');
  assert.deepEqual(selection.selectedAtomIds, [atomIds[0]]);
  assert.equal(selection.receipt.mrsFrontierDigest, originalDigest);
});

test('clopperPearsonUpper remains accurate and conservative for tiny alpha and huge trial counts', () => {
  // Tiny alpha <= 5.55e-17 down to 1e-300 must not collapse via 1 - alpha === 1.
  const tiny10 = clopperPearsonUpper(1, 10, 1e-100);
  const expectedTiny10 = 1 - Math.pow(1e-100 / 10, 1 / 9);
  assert.equal(tiny10 < 1, true, `expected < 1, got ${tiny10}`);
  assert.equal(
    Math.abs(tiny10 - expectedTiny10) < 1e-12,
    true,
    `expected ~${expectedTiny10}, got ${tiny10}`
  );

  const tiny1000 = clopperPearsonUpper(1, 1000, 1e-300);
  assert.equal(
    tiny1000 > 0.5 && tiny1000 < 0.51,
    true,
    `expected ~0.5023 for (1, 1000, 1e-300), got ${tiny1000}`
  );

  const tinyHalf = clopperPearsonUpper(500, 1000, 1e-100);
  assert.equal(
    tinyHalf > 0.8 && tinyHalf < 0.81,
    true,
    `expected ~0.802 for (500, 1000, 1e-100), got ${tinyHalf}`
  );

  // Huge trials up to Number.MAX_SAFE_INTEGER must never suffer logGamma cancellation.
  const huge5e13 = clopperPearsonUpper(5e13, 1e14, 0.05);
  assert.equal(
    huge5e13 > 0.5 && huge5e13 < 0.500001,
    true,
    `expected strictly > 0.5 for 5e13/1e14, got ${huge5e13}`
  );
  const huge5e13Median = clopperPearsonUpper(5e13, 1e14, 0.5);
  assert.equal(
    huge5e13Median > 0.5 && huge5e13Median < 0.5000001,
    true,
    `expected strictly > 0.5 for 5e13/1e14 at alpha=0.5, got ${huge5e13Median}`
  );

  const maxSafe = Number.MAX_SAFE_INTEGER;
  const nearOne = clopperPearsonUpper(maxSafe - 1, maxSafe, 0.05);
  assert.equal(
    nearOne >= (maxSafe - 1) / maxSafe && nearOne <= 1,
    true,
    `expected conservative bound >= (MAX_SAFE_INTEGER-1)/MAX_SAFE_INTEGER, got ${nearOne}`
  );
  const nearOneMinus5 = clopperPearsonUpper(maxSafe - 5, maxSafe, 0.05);
  assert.equal(
    nearOneMinus5 >= (maxSafe - 5) / maxSafe && nearOneMinus5 <= 1,
    true,
    `expected conservative bound >= (MAX_SAFE_INTEGER-5)/MAX_SAFE_INTEGER, got ${nearOneMinus5}`
  );
  const oneOfMax = clopperPearsonUpper(1, maxSafe, 0.05);
  const expectedOneOfMax = 4.743864518390586 / maxSafe;
  assert.equal(
    Math.abs(oneOfMax - expectedOneOfMax) / expectedOneOfMax < 1e-10,
    true,
    `expected ~${expectedOneOfMax} for (1, MAX_SAFE_INTEGER, 0.05), got ${oneOfMax}`
  );
  const halfMax = clopperPearsonUpper(Math.floor(maxSafe / 2), maxSafe, 0.05);
  assert.equal(
    halfMax > 0.5 && halfMax < 0.500001,
    true,
    `expected strictly > 0.5 for half MAX_SAFE_INTEGER, got ${halfMax}`
  );
});

test('runtime and evaluation reject malformed sessions, snapshot evaluation config/session once, and skip bundles with out-of-scope required transitive deps', async () => {
  const built = buildSingleAtomImage();
  const validSession = await openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
  });

  // Malformed sessions fail closed consistently in selectReflexContextV1 and evaluateReflexPolicyV1.
  const malformedSessions = [
    {
      lexicalPack: validSession.lexicalPack,
      manifest: validSession.manifest,
      reader: validSession.reader,
      atoms: validSession.atoms,
      bundles: validSession.bundles,
      projections: validSession.projections,
    },
    { ...validSession, manifest: null },
    { ...validSession, reader: {} },
    { ...validSession, config: { ...validSession.config, topK: 0 } },
    { ...validSession, config: { ...validSession.config, maxInputTokens: -1 } },
  ];
  for (const badSession of malformedSessions) {
    assert.throws(
      () => selectReflexContextV1(badSession, 'recovery provider'),
      /Invalid Reflex session/
    );
    await assert.rejects(
      () =>
        evaluateReflexPolicyV1(
          badSession,
          [{ id: '1', family: 'recovery', query: 'recovery provider' }],
          {
            modelId: 'test-model',
            revision: 'v1',
            run: async () => ({ failure: false }),
          },
          {}
        ),
      /Invalid Reflex session/
    );
  }

  // evaluateReflexPolicyV1 snapshots config.alpha/riskCeiling/minCoverage once and normalizes -0 maxInputTokens.
  let alphaReads = 0;
  let ceilingReads = 0;
  let coverageReads = 0;
  const sessionWithNegZero = {
    ...validSession,
    config: { ...validSession.config, maxInputTokens: -0 },
  };
  const evalReport = await evaluateReflexPolicyV1(
    sessionWithNegZero,
    [{ id: '1', family: 'recovery', query: 'recovery provider' }],
    {
      modelId: 'test-model',
      revision: 'v1',
      run: async () => ({ failure: false }),
    },
    {
      get alpha() {
        alphaReads++;
        return alphaReads === 1 ? 0.05 : Number.NaN;
      },
      get riskCeiling() {
        ceilingReads++;
        return ceilingReads === 1 ? 0.99 : Number.NaN;
      },
      get minCoverage() {
        coverageReads++;
        return coverageReads === 1 ? 0 : 1;
      },
      datasetSplitDigest: VALID_SPLIT_DIGEST,
    }
  );
  assert.equal(alphaReads, 1);
  assert.equal(ceilingReads, 1);
  assert.equal(coverageReads, 1);
  assert.equal(
    Object.is(evalReport.profile.contextBudget.maxInputTokens, 0),
    true
  );

  // Required atom with an out-of-scope transitive dependency yields no_applicable_bundle (not conflict_detected).
  const outOfScopeRequiredImage = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'intent',
        key: 'support.recovery',
        scope: { namespace: 'support' },
        requires: ['support.ja-dep'],
        conflicts: [],
        sourceIds: [],
        body: { phrase: 'recovery' },
      },
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'fact',
        key: 'support.ja-dep',
        scope: { namespace: 'support', locale: 'ja-JP' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { detail: 'japanese only' },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.recovery.ja',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        triggerAtomKeys: ['support.recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  const enSession = await openReflexSessionV1(
    outOfScopeRequiredImage.image.bytes,
    {
      namespace: 'support',
      locale: 'en-US',
    }
  );
  const enSelection = selectReflexContextV1(enSession, 'recovery');
  assert.equal(enSelection.disposition, 'no_applicable_bundle');
  assert.equal(enSelection.selectedBundleId, null);
});
