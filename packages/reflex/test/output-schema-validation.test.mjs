import assert from 'node:assert/strict';
import test from 'node:test';
import { validateReflexOutputSchemaV1 } from '../dist/index.js';

test('validateReflexOutputSchemaV1 rejects non-object roots, cyclic schemas, and excessive nesting depth', () => {
  for (const bad of [null, undefined, [], 'object', 42, true]) {
    assert.throws(
      () => validateReflexOutputSchemaV1(bad),
      /Invalid Reflex output schema/
    );
  }

  const cyclicProp = { type: 'object', properties: {} };
  cyclicProp.properties.self = cyclicProp;
  assert.throws(
    () => validateReflexOutputSchemaV1(cyclicProp),
    /cannot be circular/
  );

  const cyclicItems = { type: 'array' };
  cyclicItems.items = cyclicItems;
  assert.throws(
    () => validateReflexOutputSchemaV1(cyclicItems),
    /cannot be circular/
  );

  let deep = { type: 'string' };
  for (let i = 0; i < 70; i += 1) {
    deep = { type: 'array', items: deep };
  }
  assert.throws(
    () => validateReflexOutputSchemaV1(deep),
    /maximum nesting depth/
  );
});

test('validateReflexOutputSchemaV1 rejects duplicate/sparse required fields and invalid enum/const values', () => {
  assert.throws(
    () =>
      validateReflexOutputSchemaV1({ type: 'object', required: ['a', 'a'] }),
    /Duplicate Reflex output schema required field/
  );

  const sparseRequired = new Array(2);
  sparseRequired[0] = 'a';
  assert.throws(
    () =>
      validateReflexOutputSchemaV1({
        type: 'object',
        required: sparseRequired,
      }),
    /Invalid Reflex output schema required fields/
  );

  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: [] }),
    /Invalid Reflex output enum/
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: [Number.NaN] }),
    /Invalid Reflex output enum/
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: [() => 'x'] }),
    /Invalid Reflex output enum/
  );

  for (const badConst of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    () => {},
    Symbol('x'),
  ]) {
    assert.throws(
      () => validateReflexOutputSchemaV1({ const: badConst }),
      /Invalid Reflex output const/
    );
  }
  const cyclicConst = {};
  cyclicConst.self = cyclicConst;
  assert.throws(
    () => validateReflexOutputSchemaV1({ const: cyclicConst }),
    /cannot be circular/
  );

  // Valid nested DAG (shared non-circular sub-schema), finite enum/const, and unique required pass.
  const sharedLeaf = { type: 'string', enum: ['ok', 'retry'] };
  assert.doesNotThrow(() =>
    validateReflexOutputSchemaV1({
      type: 'object',
      required: ['primary', 'fallback', 'version'],
      additionalProperties: false,
      properties: {
        primary: sharedLeaf,
        fallback: sharedLeaf,
        version: { const: 1 },
      },
    })
  );
});
