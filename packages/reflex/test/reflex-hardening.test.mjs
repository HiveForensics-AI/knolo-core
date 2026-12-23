import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  buildReflexImageV1,
  openReflexSessionV1,
  selectReflexContextV1,
  validateReflexOutputV1,
  verifyReflexSelectionReceiptV1,
} from '../dist/index.js';

async function makeSessionWithBundle({ emptyTrigger = false } = {}) {
  const atom = {
    schema: 'knolo.reflex.atom/v1',
    type: 'procedure',
    key: 'ops.cite-sources',
    scope: { namespace: 'ops' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { steps: ['Always cite sources clearly.'] },
  };
  const atomId = digestDomain(
    'object',
    canonicalCbor({
      kind: 'metadata',
      bytes: canonicalCbor(atom),
      meta: {
        reflex_namespace: 'ops',
        reflex_role: 'atom',
        reflex_schema: 'knolo.reflex.atom/v1',
        reflex_type: 'procedure',
      },
    })
  );
  const built = buildReflexImageV1({
    namespace: 'ops',
    atoms: [atom],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'ops.cite-sources.default',
        namespace: 'ops',
        requiredAtomIds: [atomId],
        triggerAtomIds: emptyTrigger ? [] : [atomId],
        outputSchema: { type: 'object', required: ['answer'] },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  return openReflexSessionV1(built.image.bytes, {
    namespace: 'ops',
    topK: 3,
    maxContextAtoms: 5,
    maxInputTokens: 500,
  });
}

test('selectReflexContextV1 does not vacuously activate bundles with empty triggerAtomIds', async () => {
  const session = await makeSessionWithBundle({ emptyTrigger: true });
  const res = selectReflexContextV1(session, 'completely unrelated query xyz');
  assert.equal(res.disposition, 'no_applicable_bundle');
  assert.equal(res.selectedBundleId, null);
  assert.deepEqual(res.selectedAtomIds, []);
});

test('validateReflexOutputV1 rejects non-finite numbers, sparse arrays, cyclic inputs/schemas, omitted-type bypasses, and prototype-stripped Errors', () => {
  // Non-finite numbers rejected for number/integer
  assert.equal(
    validateReflexOutputV1(Number.NaN, { schema: { type: 'number' } }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(Number.POSITIVE_INFINITY, {
      schema: { type: 'number' },
    }).valid,
    false
  );
  assert.equal(
    validateReflexOutputV1(42, { schema: { type: 'number' } }).valid,
    true
  );

  // Unsupported schema type fails closed
  assert.equal(
    validateReflexOutputV1(() => {}, { schema: { type: 'function' } }).valid,
    false
  );

  // Omitted-type object schema still enforces required/additionalProperties
  assert.equal(
    validateReflexOutputV1(
      { extra: 1 },
      {
        schema: {
          required: ['answer'],
          properties: { answer: { type: 'string' } },
          additionalProperties: false,
        },
      }
    ).valid,
    false
  );

  // Sparse arrays rejected even without items schema
  const sparse = ['ok'];
  sparse.length = 2;
  assert.equal(
    validateReflexOutputV1(sparse, { schema: { type: 'array' } }).valid,
    false
  );

  // Cyclic value and cyclic schema fail closed without stack overflow
  const cyclic = {};
  cyclic.self = cyclic;
  const cyclicSchema = { type: 'object', properties: {} };
  cyclicSchema.properties.self = cyclicSchema;
  assert.equal(
    validateReflexOutputV1(cyclic, { schema: cyclicSchema }).valid,
    false
  );

  // Prototype-stripped Error (plain and Symbol.toStringTag-spoofed) rejected as object
  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { [Symbol.toStringTag]: 'Object', answer: 'hi' }
  );
  assert.equal(
    validateReflexOutputV1(strippedErr, {
      schema: { type: 'object', required: ['answer'] },
    }).valid,
    false
  );
});

test('verifyReflexSelectionReceiptV1 rejects toJSON spoofing and getter traps while accepting key-reordered valid receipts', async () => {
  const session = await makeSessionWithBundle({ emptyTrigger: false });
  const selected = selectReflexContextV1(session, 'cite sources');
  const receipt = selected.receipt;

  // Key-reordered valid receipt passes
  const reordered = {};
  for (const key of Object.keys(receipt).reverse()) {
    reordered[key] = receipt[key];
  }
  verifyReflexSelectionReceiptV1(session, reordered, 'cite sources');

  // Spoofed toJSON object fails closed
  const forged = {
    toJSON() {
      return receipt;
    },
  };
  assert.throws(
    () => verifyReflexSelectionReceiptV1(session, forged, 'cite sources'),
    /replay mismatch/
  );

  // Prototype-inherited receipt fails closed
  const inherited = Object.create(receipt);
  assert.throws(
    () => verifyReflexSelectionReceiptV1(session, inherited, 'cite sources'),
    /replay mismatch/
  );
});
