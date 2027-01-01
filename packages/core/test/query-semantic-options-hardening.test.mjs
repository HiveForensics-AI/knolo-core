import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  buildPack,
  mountPack,
  query,
  queryWithPlan,
  validateSemanticQueryOptions,
} from '../dist/index.js';

function getArgumentsObject() {
  return arguments;
}

function makeExotics() {
  const crossRealmDate = vm.runInNewContext('new Date()');
  const crossRealmErr = vm.runInNewContext('new Error("cross")');
  const strippedErrWithTag = Object.setPrototypeOf(
    new Error('tagged'),
    Object.prototype
  );
  delete strippedErrWithTag.message;
  delete strippedErrWithTag.stack;
  Object.defineProperty(strippedErrWithTag, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
    configurable: true,
  });

  const strippedUncloneableErr = Object.assign(
    Object.setPrototypeOf(new Error('uncloneable'), null),
    {
      [Symbol.toStringTag]: 'Object',
      fn: () => {},
    }
  );

  return [
    new Date(),
    new RegExp('a'),
    new Map(),
    new Set(),
    new WeakMap(),
    new WeakSet(),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    Promise.resolve(),
    new ArrayBuffer(8),
    new DataView(new ArrayBuffer(8)),
    new Uint8Array(4),
    new Float32Array(2),
    new Number(1),
    new String('x'),
    new Boolean(true),
    Object(Symbol('s')),
    Object(1n),
    getArgumentsObject(),
    new Error('boom'),
    Object.setPrototypeOf(new Date(), Object.prototype),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(new Error('stripped'), Object.prototype),
    Object.setPrototypeOf(new Error('null-proto'), null),
    Object.setPrototypeOf(crossRealmDate, Object.prototype),
    Object.setPrototypeOf(crossRealmErr, Object.prototype),
    strippedErrWithTag,
    strippedUncloneableErr,
    Date.prototype,
    Error.prototype,
    WeakRef.prototype,
  ];
}

test('validateSemanticQueryOptions rejects primitives, arrays, exotic built-ins, revoked Proxies, and throwing ownKeys', () => {
  assert.doesNotThrow(() => validateSemanticQueryOptions(undefined));

  for (const nonPlain of [
    null,
    false,
    0,
    '',
    Number.NaN,
    true,
    42,
    'rerank',
    [],
    () => {},
    ...makeExotics(),
  ]) {
    assert.throws(
      () => validateSemanticQueryOptions(nonPlain),
      /semantic must be a plain object/
    );
  }

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => validateSemanticQueryOptions(revoked),
    /semantic must be a plain object/
  );

  const throwingOwnKeys = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('ownKeys boom');
      },
    }
  );
  assert.throws(
    () => validateSemanticQueryOptions(throwingOwnKeys),
    /semantic must be a plain object/
  );
});

test('validateSemanticQueryOptions rejects falsy, primitive, exotic, and revoked nested provider and blend objects', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badNested of [
    null,
    false,
    0,
    '',
    true,
    42,
    'bad',
    [],
    revoked,
    ...makeExotics(),
  ]) {
    assert.throws(
      () => validateSemanticQueryOptions({ provider: badNested }),
      /semantic\.provider must be a plain object/
    );
    assert.throws(
      () => validateSemanticQueryOptions({ blend: badNested }),
      /semantic\.blend must be a plain object/
    );
  }
});

test('validateSemanticQueryOptions rejects custom prototypes, accepts null-prototype, and reads each option field at most once', () => {
  const customProto = Object.create({
    enabled: 'invalid',
    topN: -1,
    provider: { type: 'invalid', modelId: '' },
    blend: { enabled: 'invalid', wLex: -1 },
  });
  assert.throws(
    () => validateSemanticQueryOptions(customProto),
    /semantic must be a plain object/
  );

  const nullProto = Object.assign(Object.create(null), {
    enabled: true,
    topN: 5,
    provider: Object.assign(Object.create(null), {
      type: 'ollama',
      modelId: 'nomic-embed-text',
    }),
    blend: Object.assign(Object.create(null), {
      enabled: true,
      wLex: 0.7,
      wSem: 0.3,
    }),
  });
  assert.doesNotThrow(() => validateSemanticQueryOptions(nullProto));

  let enabledReads = 0;
  let providerReads = 0;
  let blendReads = 0;
  let wLexReads = 0;
  let modelIdReads = 0;
  const singleReadOpts = {
    get enabled() {
      enabledReads += 1;
      return enabledReads === 1 ? true : 'invalid';
    },
    get provider() {
      providerReads += 1;
      return providerReads === 1
        ? {
            type: 'ollama',
            get modelId() {
              modelIdReads += 1;
              return modelIdReads === 1 ? 'nomic-embed-text' : '';
            },
          }
        : null;
    },
    get blend() {
      blendReads += 1;
      return blendReads === 1
        ? {
            enabled: true,
            get wLex() {
              wLexReads += 1;
              return wLexReads === 1 ? 0.5 : -10;
            },
            wSem: 0.5,
          }
        : null;
    },
    get unrelatedGetter() {
      throw new Error('should not be invoked');
    },
  };

  assert.doesNotThrow(() => validateSemanticQueryOptions(singleReadOpts));
  assert.equal(enabledReads, 1);
  assert.equal(providerReads, 1);
  assert.equal(modelIdReads, 1);
  assert.equal(blendReads, 1);
  assert.equal(wLexReads, 1);

  assert.throws(
    () =>
      validateSemanticQueryOptions({
        get topN() {
          throw new Error('getter boom');
        },
      }),
    /failed to read semantic\.topN/
  );
});

test('query and queryWithPlan enforce hardened semantic options validation', async () => {
  const bytes = await buildPack([
    { id: 'doc-1', text: 'Deterministic query semantic validation.' },
  ]);
  const pack = await mountPack({ src: bytes });

  const strippedErr = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  assert.throws(
    () => query(pack, 'deterministic', { semantic: strippedErr }),
    /semantic must be a plain object/
  );
  assert.throws(
    () =>
      queryWithPlan(pack, 'deterministic', {
        semantic: { blend: new WeakRef({}) },
      }),
    /semantic\.blend must be a plain object/
  );

  const validNullProto = Object.assign(Object.create(null), {
    enabled: false,
    blend: Object.assign(Object.create(null), {
      enabled: true,
      wLex: 0.75,
      wSem: 0.25,
    }),
  });
  const res = queryWithPlan(pack, 'deterministic', {
    semantic: validNullProto,
  });
  assert.equal(res.hits.length, 1);
});
