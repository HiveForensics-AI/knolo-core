import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CEG_LIMITS } from '../dist/experimental/kar/authoring/constants.js';
import {
  canonicalCegSource,
  interpretCegSource,
} from '../dist/experimental/kar/authoring/model.js';

function makeValidSource(overrides = {}) {
  return {
    format: 'ceg-source-1',
    concepts: { a: { label: 'Alpha', note: 'Note' } },
    evidence: { e1: { source: 'policy.md', namespace: 'ns1' } },
    relations: [{ from: 'a', type: 'supports', to: 'a' }],
    bindings: [
      {
        concept: 'a',
        evidence: 'e1',
        requirements: ['r1'],
        authority: 0,
      },
    ],
    requirements: ['r1'],
    ...overrides,
  };
}

function makeNonPlainObjects() {
  class CustomRecord {
    constructor() {
      this.format = 'ceg-source-1';
      this.label = 'Alpha';
    }
  }
  const reparentedMap = new Map();
  Object.setPrototypeOf(reparentedMap, Object.prototype);
  const reparentedSet = new Set();
  Object.setPrototypeOf(reparentedSet, Object.prototype);
  const reparentedDate = new Date('2026-01-01T00:00:00Z');
  Object.setPrototypeOf(reparentedDate, null);
  const reparentedRegExp = /alpha/;
  Object.setPrototypeOf(reparentedRegExp, null);
  const reparentedUint8 = new Uint8Array(2);
  Object.setPrototypeOf(reparentedUint8, Object.prototype);
  const crossRealmError = vm.runInNewContext('new Error("cross-realm")');
  const reparentedCrossRealmError = vm.runInNewContext(
    'const e = new Error("reparented"); Object.setPrototypeOf(e, null); e;'
  );
  const ownTagObject = Object.defineProperty(
    {
      format: 'ceg-source-1',
      concepts: {},
      evidence: {},
      relations: [],
      bindings: [],
      requirements: [],
    },
    Symbol.toStringTag,
    { value: 'Object' }
  );
  const ownTagConcept = Object.defineProperty(
    { label: 'Alpha' },
    Symbol.toStringTag,
    { value: 'Map' }
  );
  const throwingProtoProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('blocked');
      },
    }
  );
  const rejectedPromise = Promise.reject(new Error('rejected'));
  rejectedPromise.catch(() => {});

  return [
    ['Date', new Date('2026-01-01T00:00:00Z')],
    ['InvalidDate', new Date(NaN)],
    ['RegExp', /alpha/],
    ['Map', new Map()],
    ['Set', new Set()],
    ['WeakMap', new WeakMap()],
    ['WeakSet', new WeakSet()],
    ['Error', new Error('boom')],
    ['CrossRealmError', crossRealmError],
    ['ReparentedCrossRealmError', reparentedCrossRealmError],
    ['Uint8Array', new Uint8Array(2)],
    ['Buffer', Buffer.from('ab')],
    ['ArrayBuffer', new ArrayBuffer(4)],
    ['DataView', new DataView(new ArrayBuffer(4))],
    ['Promise', rejectedPromise],
    ['Number', new Number(1)],
    ['String', new String('s')],
    ['Boolean', new Boolean(true)],
    ['SymbolObject', Object(Symbol('s'))],
    ['BigIntObject', Object(1n)],
    ['CustomClass', new CustomRecord()],
    ['ReparentedMap', reparentedMap],
    ['ReparentedSet', reparentedSet],
    ['ReparentedDate', reparentedDate],
    ['ReparentedRegExp', reparentedRegExp],
    ['ReparentedUint8Array', reparentedUint8],
    ['OwnToStringTagObject', ownTagObject],
    ['OwnToStringTagConcept', ownTagConcept],
    ['ThrowingProtoProxy', throwingProtoProxy],
  ];
}

test('interpretCegSource rejects non-plain, built-in exotic, Error, and Symbol.toStringTag objects at top-level and nested positions', () => {
  for (const [label, bad] of makeNonPlainObjects()) {
    const topRes = interpretCegSource(bad, CEG_LIMITS);
    assert.equal(topRes.ok, false, `top-level should reject ${label}`);
    assert.ok(
      topRes.diagnostics.some(
        (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === ''
      ),
      `top-level diagnostic for ${label}`
    );

    const conceptsRes = interpretCegSource(
      makeValidSource({ concepts: bad }),
      CEG_LIMITS
    );
    assert.equal(conceptsRes.ok, false, `concepts should reject ${label}`);

    const conceptEntryRes = interpretCegSource(
      makeValidSource({ concepts: { a: bad } }),
      CEG_LIMITS
    );
    assert.equal(
      conceptEntryRes.ok,
      false,
      `concepts.a should reject ${label}`
    );

    const evidenceRes = interpretCegSource(
      makeValidSource({ evidence: bad }),
      CEG_LIMITS
    );
    assert.equal(evidenceRes.ok, false, `evidence should reject ${label}`);

    const selectorRes = interpretCegSource(
      makeValidSource({ evidence: { e1: bad } }),
      CEG_LIMITS
    );
    assert.equal(selectorRes.ok, false, `evidence.e1 should reject ${label}`);

    const metaRes = interpretCegSource(
      makeValidSource({ evidence: { e1: { meta: bad } } }),
      CEG_LIMITS
    );
    assert.equal(metaRes.ok, false, `evidence.e1.meta should reject ${label}`);
  }

  // Plain object and null-prototype plain objects stay accepted.
  const nullProto = Object.assign(Object.create(null), makeValidSource());
  nullProto.concepts = Object.create(null);
  nullProto.concepts.a = Object.assign(Object.create(null), {
    label: 'Alpha',
  });
  nullProto.evidence = Object.create(null);
  nullProto.evidence.e1 = Object.assign(Object.create(null), {
    meta: Object.assign(Object.create(null), { source: 'policy.md' }),
  });
  const okNull = interpretCegSource(nullProto, CEG_LIMITS);
  assert.equal(okNull.ok, true, JSON.stringify(okNull.diagnostics));
});

test('Node 20/22 simulation without Error.isError still rejects cross-realm Error, reparented exotics, and own Symbol.toStringTag', async () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(Error, 'isError');
  Object.defineProperty(Error, 'isError', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  try {
    const mod =
      await import('../dist/experimental/kar/authoring/model.js?node20sim=1');
    const crossRealmErr = vm.runInNewContext('new Error("node20")');
    const reparentedErr = vm.runInNewContext(
      'const e = new Error("node20-null"); Object.setPrototypeOf(e, null); e;'
    );
    const reparentedMap = new Map();
    Object.setPrototypeOf(reparentedMap, Object.prototype);
    const tagged = Object.defineProperty(
      makeValidSource(),
      Symbol.toStringTag,
      {
        value: 'Object',
      }
    );
    for (const bad of [crossRealmErr, reparentedErr, reparentedMap, tagged]) {
      const res = mod.interpretCegSource(bad, CEG_LIMITS);
      assert.equal(res.ok, false);
    }
    const ok = mod.interpretCegSource(makeValidSource(), CEG_LIMITS);
    assert.equal(ok.ok, true);
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(Error, 'isError', originalDescriptor);
    } else {
      delete Error.isError;
    }
  }
});

test('interpretCegSource enforces binding requirement limit before iterating and blocks iterator/sparse/length-mutation attacks', () => {
  // Huge sparse array must fail immediately with a single CEG_LIMIT_EXCEEDED diagnostic.
  const hugeReqs = new Array(1_000_000);
  const start = Date.now();
  const limitRes = interpretCegSource(
    makeValidSource({
      bindings: [
        { concept: 'a', evidence: 'e1', requirements: hugeReqs, authority: 0 },
      ],
    }),
    CEG_LIMITS
  );
  const elapsedMs = Date.now() - start;
  assert.equal(limitRes.ok, false);
  assert.ok(elapsedMs < 500, `expected fast rejection, took ${elapsedMs}ms`);
  assert.equal(limitRes.diagnostics.length, 1);
  assert.equal(limitRes.diagnostics[0].code, 'CEG_LIMIT_EXCEEDED');
  assert.equal(limitRes.diagnostics[0].path, 'bindings[0].requirements');

  // Own Symbol.iterator must not hide invalid indexed elements.
  const spoofedIterable = [123];
  Object.defineProperty(spoofedIterable, Symbol.iterator, {
    value: function* () {
      yield 'r1';
    },
  });
  const iterRes = interpretCegSource(
    makeValidSource({ requirements: spoofedIterable }),
    CEG_LIMITS
  );
  assert.equal(iterRes.ok, false);
  assert.ok(
    iterRes.diagnostics.some(
      (d) => d.code === 'CEG_INVALID_IDENTIFIER' && d.path === 'requirements'
    )
  );

  // Sparse hole in top-level and binding requirements must fail closed.
  const sparseReqs = new Array(2);
  sparseReqs[1] = 'r1';
  const sparseTopRes = interpretCegSource(
    makeValidSource({ requirements: sparseReqs }),
    CEG_LIMITS
  );
  assert.equal(sparseTopRes.ok, false);
  assert.ok(
    sparseTopRes.diagnostics.some(
      (d) => d.code === 'CEG_INVALID_IDENTIFIER' && d.path === 'requirements'
    )
  );

  // Length mutation during iteration fails closed for requirements, relations, and bindings.
  const mutatingReqs = ['r1'];
  Object.defineProperty(mutatingReqs, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingReqs.push('r2');
      return 'r1';
    },
  });
  const mutReqRes = interpretCegSource(
    makeValidSource({ requirements: mutatingReqs }),
    CEG_LIMITS
  );
  assert.equal(mutReqRes.ok, false);
  assert.ok(
    mutReqRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'requirements'
    )
  );

  const mutatingRelations = [{ from: 'a', type: 'supports', to: 'a' }];
  Object.defineProperty(mutatingRelations, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingRelations.push({ from: 'a', type: 'supports', to: 'a' });
      return { from: 'a', type: 'supports', to: 'a' };
    },
  });
  const mutRelRes = interpretCegSource(
    makeValidSource({ relations: mutatingRelations }),
    CEG_LIMITS
  );
  assert.equal(mutRelRes.ok, false);
  assert.ok(
    mutRelRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'relations'
    )
  );

  const mutatingBindings = [
    { concept: 'a', evidence: 'e1', requirements: ['r1'] },
  ];
  Object.defineProperty(mutatingBindings, '0', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingBindings.length = 0;
      return { concept: 'a', evidence: 'e1', requirements: ['r1'] };
    },
  });
  const mutBindRes = interpretCegSource(
    makeValidSource({ bindings: mutatingBindings }),
    CEG_LIMITS
  );
  assert.equal(mutBindRes.ok, false);
  assert.ok(
    mutBindRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'bindings'
    )
  );

  // Exact limit boundary remains accepted.
  const exactReqs = Array.from(
    { length: CEG_LIMITS.maxRequirementsPerBinding },
    (_, i) => `req-${i}`
  );
  const exactRes = interpretCegSource(
    makeValidSource({
      requirements: exactReqs,
      bindings: [{ concept: 'a', evidence: 'e1', requirements: exactReqs }],
    }),
    CEG_LIMITS
  );
  assert.equal(exactRes.ok, true, JSON.stringify(exactRes.diagnostics));
});

test('canonicalCegSource snapshots getters once, ignores inherited selector keys, and skips reserved keys', () => {
  const counts = {
    label: 0,
    note: 0,
    namespace: 0,
    requirements: 0,
    from: 0,
    type: 0,
    to: 0,
  };
  const concept = {
    get label() {
      counts.label += 1;
      return counts.label === 1 ? 'Alpha' : 'Mutated';
    },
    get note() {
      counts.note += 1;
      return counts.note === 1 ? 'Note' : 'Mutated';
    },
  };
  const selector = {
    source: 'policy.md',
    get namespace() {
      counts.namespace += 1;
      return counts.namespace === 1 ? 'ns1' : undefined;
    },
  };
  const relation = {
    get from() {
      counts.from += 1;
      return counts.from === 1 ? 'a' : 'mutated';
    },
    get type() {
      counts.type += 1;
      return counts.type === 1 ? 'supports' : 'mutated';
    },
    get to() {
      counts.to += 1;
      return counts.to === 1 ? 'a' : 'mutated';
    },
  };
  const binding = {
    concept: 'a',
    evidence: 'e1',
    get requirements() {
      counts.requirements += 1;
      return counts.requirements === 1 ? ['r2', 'r1'] : ['mutated'];
    },
    authority: 0,
  };
  const concepts = Object.create(null);
  concepts.a = concept;
  concepts.__proto__ = { label: 'Injected' };
  const evidence = Object.create(null);
  evidence.e1 = selector;
  evidence.inherited = Object.create({ objectId: 'inherited' });
  evidence.__proto__ = { objectId: 'injected' };

  const canonical = canonicalCegSource({
    format: 'ceg-source-1',
    concepts,
    evidence,
    relations: [relation],
    bindings: [binding],
    requirements: ['r2', 'r1'],
  });
  assert.deepEqual(counts, {
    label: 1,
    note: 1,
    namespace: 1,
    requirements: 1,
    from: 1,
    type: 1,
    to: 1,
  });
  assert.equal(canonical.concepts.a.label, 'Alpha');
  assert.equal(canonical.concepts.a.note, 'Note');
  assert.equal(Object.hasOwn(canonical.concepts, '__proto__'), false);
  assert.equal(Object.hasOwn(canonical.evidence, '__proto__'), false);
  assert.equal(Object.hasOwn(canonical.evidence, 'inherited'), false);
  assert.deepEqual(canonical.evidence.e1, {
    source: 'policy.md',
    namespace: 'ns1',
  });
  assert.deepEqual(canonical.relations, [
    { from: 'a', type: 'supports', to: 'a' },
  ]);
  assert.deepEqual(canonical.bindings[0].requirements, ['r1', 'r2']);
  assert.equal(Object.is(canonical.bindings[0].authority, 0), true);

  // Sibling deletion during interpretConcepts must use ownProp instead of falling back.
  const deletingConcepts = {};
  Object.defineProperty(deletingConcepts, 'a', {
    enumerable: true,
    configurable: true,
    get() {
      delete deletingConcepts.b;
      return { label: 'Alpha' };
    },
  });
  deletingConcepts.b = { label: 'Beta' };
  const delRes = interpretCegSource(
    makeValidSource({ concepts: deletingConcepts }),
    CEG_LIMITS
  );
  assert.equal(delRes.ok, false);
  assert.ok(
    delRes.diagnostics.some(
      (d) => d.code === 'CEG_SOURCE_INVALID' && d.path === 'concepts.b'
    )
  );
});
