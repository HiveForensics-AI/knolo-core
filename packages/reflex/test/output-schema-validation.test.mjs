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

test('validateReflexOutputSchemaV1 rejects revoked Proxies, exotic built-ins, own undefined const, and single-reads const', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const nonTypeError = (pattern) => (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    pattern.test(err.message);

  assert.throws(
    () => validateReflexOutputSchemaV1(revoked),
    nonTypeError(/Invalid Reflex output schema/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ type: 'object', required: revoked }),
    nonTypeError(/Invalid Reflex output schema required fields/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ type: 'object', properties: revoked }),
    nonTypeError(/Invalid Reflex output schema properties/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ type: 'array', items: revoked }),
    nonTypeError(/Invalid Reflex output array item schema/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: revoked }),
    nonTypeError(/Invalid Reflex output enum/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: [revoked] }),
    nonTypeError(/Invalid Reflex output enum/)
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ const: revoked }),
    nonTypeError(/Invalid Reflex output const/)
  );

  const strippedDate = Object.setPrototypeOf(new Date(), null);
  for (const exotic of [
    new Date(),
    new Map([['a', Number.NaN]]),
    new Set([1]),
    /re/,
    new Uint8Array([1, 2]),
    new Error('boom'),
    strippedDate,
  ]) {
    assert.throws(
      () => validateReflexOutputSchemaV1({ const: exotic }),
      /Invalid Reflex output const/
    );
    assert.throws(
      () => validateReflexOutputSchemaV1({ enum: [exotic] }),
      /Invalid Reflex output enum/
    );
  }

  // Own { const: undefined } must be rejected (matches runtime own(schema, 'const'))
  assert.throws(
    () => validateReflexOutputSchemaV1({ const: undefined }),
    /Invalid Reflex output const/
  );

  // Single-read check on schema.const getter
  let constReads = 0;
  const schemaWithGetter = {};
  Object.defineProperty(schemaWithGetter, 'const', {
    enumerable: true,
    get() {
      constReads += 1;
      return constReads === 1 ? 'ok' : Number.NaN;
    },
  });
  assert.doesNotThrow(() => validateReflexOutputSchemaV1(schemaWithGetter));
  assert.equal(constReads, 1);

  // Null-prototype plain object remains valid inside const/enum
  const nullProto = Object.assign(Object.create(null), { status: 'ok' });
  assert.doesNotThrow(() => validateReflexOutputSchemaV1({ const: nullProto }));
});

test('validateReflexOutputSchemaV1 fails closed with domain Error on throwing Proxy traps and prototype-stripped exotics', () => {
  const domainError = (pattern) => (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    pattern.test(err.message);

  const throwingOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new TypeError('ownKeys-boom');
      },
    }
  );
  assert.throws(
    () => validateReflexOutputSchemaV1(throwingOwnKeys),
    domainError(/Invalid Reflex output schema\./)
  );

  const throwingDesc = new Proxy(
    { type: 'string' },
    {
      ownKeys() {
        return ['type'];
      },
      getOwnPropertyDescriptor() {
        throw new TypeError('desc-boom');
      },
    }
  );
  assert.throws(
    () => validateReflexOutputSchemaV1(throwingDesc),
    domainError(/Invalid Reflex output schema\./)
  );

  const throwingRequired = new Proxy(['a'], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') throw new TypeError('req-desc-boom');
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(
    () =>
      validateReflexOutputSchemaV1({
        type: 'object',
        required: throwingRequired,
      }),
    domainError(/Invalid Reflex output schema required fields\./)
  );

  const throwingProperties = new Proxy(
    { a: { type: 'string' } },
    {
      ownKeys() {
        throw new TypeError('props-ownKeys-boom');
      },
    }
  );
  assert.throws(
    () =>
      validateReflexOutputSchemaV1({
        type: 'object',
        properties: throwingProperties,
      }),
    domainError(/Invalid Reflex output schema properties\./)
  );

  const throwingEnumArr = new Proxy(['ok'], {
    get(target, prop, receiver) {
      if (prop === '0') throw new TypeError('enum-get-boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => validateReflexOutputSchemaV1({ enum: throwingEnumArr }),
    domainError(/Invalid Reflex output enum\./)
  );

  const throwingConstObj = new Proxy(
    { a: 1 },
    {
      ownKeys() {
        throw new TypeError('const-ownKeys-boom');
      },
    }
  );
  assert.throws(
    () => validateReflexOutputSchemaV1({ const: throwingConstObj }),
    domainError(/Invalid Reflex output const\./)
  );

  const strippedMap = Object.setPrototypeOf(new Map([['a', 1]]), null);
  const strippedSet = Object.setPrototypeOf(new Set([1]), null);
  const strippedTaggedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedTaggedError, Symbol.toStringTag, {
    value: 'Object',
  });
  for (const exotic of [strippedMap, strippedSet, strippedTaggedError]) {
    assert.throws(
      () => validateReflexOutputSchemaV1({ const: exotic }),
      domainError(/Invalid Reflex output const\./)
    );
    assert.throws(
      () => validateReflexOutputSchemaV1({ enum: [exotic] }),
      domainError(/Invalid Reflex output enum\./)
    );
  }
});

test('validateReflexOutputSchemaV1 rejects exotic built-ins and prototype-stripped Errors at root, properties, property child, and items', () => {
  const domainError = (pattern) => (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    pattern.test(err.message);

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedTaggedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  Object.defineProperty(reparentedTaggedError, Symbol.toStringTag, {
    value: 'Object',
  });
  const rejectedPromise = Promise.reject(new Error('noop'));
  rejectedPromise.catch(() => {});

  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedFinalizationRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedRejectedPromise = Object.setPrototypeOf(
    (() => {
      const p = Promise.reject(new Error('stripped-noop'));
      p.catch(() => {});
      return p;
    })(),
    null
  );

  const exotics = [
    new Date(),
    new Map(),
    new Set(),
    new WeakRef({}),
    strippedWeakRef,
    strippedFinalizationRegistry,
    Promise.resolve(1),
    rejectedPromise,
    strippedRejectedPromise,
    strippedError,
    reparentedTaggedError,
  ];
  for (const exotic of [
    strippedWeakRef,
    strippedFinalizationRegistry,
    strippedRejectedPromise,
  ]) {
    assert.throws(
      () => validateReflexOutputSchemaV1({ const: exotic }),
      domainError(/Invalid Reflex output const\./)
    );
    assert.throws(
      () => validateReflexOutputSchemaV1({ enum: [exotic] }),
      domainError(/Invalid Reflex output enum\./)
    );
  }
  for (const exotic of exotics) {
    assert.throws(
      () => validateReflexOutputSchemaV1(exotic),
      domainError(/Invalid Reflex output schema\./)
    );
    assert.throws(
      () =>
        validateReflexOutputSchemaV1({
          type: 'object',
          properties: exotic,
        }),
      domainError(/Invalid Reflex output schema properties\./)
    );
    assert.throws(
      () =>
        validateReflexOutputSchemaV1({
          type: 'object',
          properties: { a: exotic },
        }),
      domainError(/Invalid Reflex output property schema\./)
    );
    assert.throws(
      () =>
        validateReflexOutputSchemaV1({
          type: 'array',
          items: exotic,
        }),
      domainError(/Invalid Reflex output array item schema\./)
    );
  }
});
