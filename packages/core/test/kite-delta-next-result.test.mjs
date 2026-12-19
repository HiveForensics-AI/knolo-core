import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  parseKiteCertificate,
  reviewKiteDelta,
} from '../dist/kite/index.js';

const QUESTION = 'Can contractor A access production?';

function image(chunks, sequence) {
  return createKnowledgeImageV5({
    actor: 'kite-delta-next-result',
    sequence,
    objects: chunks.map((chunk) => ({
      kind: 'chunk',
      bytes: Buffer.from(`${chunk.text}\n`),
      meta: { source: chunk.source },
    })),
  });
}

const sessionInput = {
  contract: {
    format: 'knolo-kite-contract-1',
    question: QUESTION,
    obligations: [
      { id: 'policy', kind: 'authority', term: 'security policy' },
      { id: 'exception', kind: 'qualification', term: 'contractor exception' },
      { id: 'approval', kind: 'evidence', term: 'contractor approval' },
    ],
  },
  rules: {
    format: 'knolo-kite-rules-1',
    proposition: 'contractor access',
    support: ['exception'],
    oppose: ['policy'],
    require: ['approval'],
    conflicts: [{ left: 'exception', right: 'policy' }],
    completeness: [
      { id: 'register', collection: 'approvals', obligationId: 'approval' },
    ],
  },
  completeness: {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'register', collection: 'approvals', signed: true }],
  },
};

const chunks = [
  {
    text: 'The contractor exception allows restricted access.',
    source: 'exception.md',
  },
  { text: 'Contractor approval is recorded for A.', source: 'approval.md' },
];

async function evaluate(bytes) {
  return evaluateKiteSession(
    createKiteSession({ image: bytes, ...sessionInput })
  );
}

function quietDelta(from, to) {
  return {
    format: 'knolo-kite-delta-1',
    fromStateRoot: from.stateRoot,
    toStateRoot: to.stateRoot,
    retractedSources: [],
    insertedCollections: ['notes'],
    changedObligationIds: [],
  };
}

function deltaError(message, path) {
  return (error) =>
    error instanceof KiteError &&
    error.code === 'KITE_DELTA_INVALID' &&
    error.message === message &&
    error.path === path;
}

async function fixture() {
  const previous = await evaluate(image(chunks, 1).bytes);
  const next = await evaluate(
    image(
      [
        ...chunks,
        { text: 'The office calendar lists a meeting.', source: 'calendar.md' },
      ],
      2
    ).bytes
  );
  const delta = quietDelta(previous, next);
  return { previous, next, delta };
}

test('reviewKiteDelta reports a missing next result', async () => {
  const { previous, delta } = await fixture();
  for (const next of [null, undefined]) {
    assert.throws(
      () => reviewKiteDelta({ certificate: previous.certificate, delta, next }),
      deltaError('Next result must be an object.', 'next'),
      String(next)
    );
  }
});

test('reviewKiteDelta reports a next result without readable dependencies', async () => {
  const { previous, next, delta } = await fixture();
  const without = { ...next };
  delete without.dependencies;
  for (const value of [
    without,
    { ...next, dependencies: null },
    { ...next, dependencies: [] },
  ]) {
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta,
          next: value,
        }),
      deltaError(
        'Next result dependencies must be an object.',
        'next.dependencies'
      )
    );
  }
  for (const key of ['obligationIds', 'negativeCollections']) {
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta,
          next: {
            ...next,
            dependencies: { ...next.dependencies, [key]: null },
          },
        }),
      deltaError(`next.${key} must be a string array.`, `next.${key}`),
      key
    );
  }
});

test('reviewKiteDelta keeps its result and its other next-result errors', async () => {
  const { previous, next, delta } = await fixture();
  assert.deepEqual(
    reviewKiteDelta({ certificate: previous.certificate, delta, next }),
    {
      invalidated: false,
      verdict: previous.verdict,
      fullVerdict: next.verdict,
      same: previous.verdict === next.verdict,
    }
  );
  // Arrays and primitives are rejected as non-object next results.
  for (const value of [[], 'x']) {
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta,
          next: value,
        }),
      deltaError('Next result must be an object.', 'next')
    );
  }
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: { ...next, question: 'Another question?' },
      }),
    deltaError(
      'Next result answers a different question than the certificate.',
      'next.question'
    )
  );
});

test('reviewKiteDelta validates certificate, delta, and next in #1695 order', async () => {
  const { previous, next, delta } = await fixture();
  const wrongFrom = { ...delta, fromStateRoot: 'sha256-' + '1'.repeat(64) };
  const wrongTo = { ...delta, toStateRoot: 'sha256-' + '2'.repeat(64) };
  const without = { ...next };
  delete without.dependencies;
  const review = (d, value) => () =>
    reviewKiteDelta({
      certificate: previous.certificate,
      delta: d,
      next: value,
    });

  // Missing next is rejected during eager snapshotNextResult before fromStateRoot comparison.
  for (const value of [null, undefined]) {
    assert.throws(
      review(wrongFrom, value),
      deltaError('Next result must be an object.', 'next'),
      String(value)
    );
  }
  assert.throws(
    review(wrongTo, {}),
    deltaError(
      'Next result stateRoot must be a non-empty string.',
      'next.stateRoot'
    )
  );
  assert.throws(
    review(wrongTo, without),
    deltaError(
      'Next result dependencies must be an object.',
      'next.dependencies'
    )
  );
  assert.throws(
    review(wrongFrom, next),
    deltaError(
      'Delta fromStateRoot does not match the certificate.',
      'delta.fromStateRoot'
    )
  );
  assert.throws(
    review(wrongTo, next),
    deltaError(
      'Delta toStateRoot does not match the next image.',
      'delta.toStateRoot'
    )
  );
});

test('reviewKiteDelta reads next, obligationIds and negativeCollections once', async () => {
  const { previous, next, delta } = await fixture();
  let nextReads = 0;
  let obligationReads = 0;
  let negativeReads = 0;
  const dependencies = {
    get obligationIds() {
      obligationReads += 1;
      return obligationReads === 1 ? next.dependencies.obligationIds : null;
    },
    get negativeCollections() {
      negativeReads += 1;
      return negativeReads === 1 ? next.dependencies.negativeCollections : null;
    },
  };
  const nextValue = { ...next, dependencies };
  const input = {
    certificate: previous.certificate,
    delta,
    get next() {
      nextReads += 1;
      return nextReads === 1 ? nextValue : null;
    },
  };
  assert.deepEqual(reviewKiteDelta(input), {
    invalidated: false,
    verdict: previous.verdict,
    fullVerdict: next.verdict,
    same: previous.verdict === next.verdict,
  });
  assert.equal(nextReads, 1);
  assert.equal(obligationReads, 1);
  assert.equal(negativeReads, 1);
});

test('reviewKiteDelta rejects missing or invalid next.verdict for quiet and invalidating deltas', async () => {
  const { previous, next, delta } = await fixture();
  const invalidatingDelta = {
    ...delta,
    changedObligationIds: [previous.certificate.obligationIds[0]],
  };
  const withoutVerdict = { ...next };
  delete withoutVerdict.verdict;
  for (const currentDelta of [delta, invalidatingDelta]) {
    for (const candidate of [
      withoutVerdict,
      { ...next, verdict: null },
      { ...next, verdict: 'not-a-verdict' },
      { ...next, verdict: {} },
    ]) {
      assert.throws(
        () =>
          reviewKiteDelta({
            certificate: previous.certificate,
            delta: currentDelta,
            next: candidate,
          }),
        deltaError(
          'Next result verdict must be a valid KITE verdict.',
          'next.verdict'
        )
      );
    }
  }
});

test('reviewKiteDelta rejects sparse arrays, inherited indices, and ignores redefined every()', async () => {
  const { previous, next, delta } = await fixture();
  const sparse = new Array(next.dependencies.obligationIds.length);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: { ...next.dependencies, obligationIds: sparse },
        },
      }),
    deltaError('next.obligationIds must not be sparse.', 'next.obligationIds')
  );

  // Inherited indices on a sparse array must not satisfy sameList.
  const inheritedProto = Object.assign(
    Object.create(Array.prototype),
    Object.fromEntries(next.dependencies.obligationIds.map((id, i) => [i, id]))
  );
  const inherited = new Array(next.dependencies.obligationIds.length);
  Object.setPrototypeOf(inherited, inheritedProto);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: { ...next.dependencies, obligationIds: inherited },
        },
      }),
    deltaError('next.obligationIds must not be sparse.', 'next.obligationIds')
  );

  // Redefined every() must not be called.
  let everyCalled = false;
  const withCustomEvery = [...next.dependencies.obligationIds];
  withCustomEvery.every = () => {
    everyCalled = true;
    return false;
  };
  const result = reviewKiteDelta({
    certificate: previous.certificate,
    delta,
    next: {
      ...next,
      dependencies: { ...next.dependencies, obligationIds: withCustomEvery },
    },
  });
  assert.equal(everyCalled, false);
  assert.equal(result.verdict, previous.verdict);
});

test('reviewKiteDelta converts throwing getters and revoked Proxies into KITE_DELTA_INVALID', async () => {
  const { previous, next, delta } = await fixture();

  // Throwing getter on input.next
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        get next() {
          throw new Error('boom next');
        },
      }),
    deltaError('Next result must be an object.', 'next')
  );

  // Throwing getter on next.dependencies
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          get dependencies() {
            throw new Error('boom deps');
          },
        },
      }),
    deltaError(
      'Next result dependencies must be an object.',
      'next.dependencies'
    )
  );

  // Revoked Proxy as dependencies
  const revokedDeps = Proxy.revocable({}, {});
  revokedDeps.revoke();
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: { ...next, dependencies: revokedDeps.proxy },
      }),
    deltaError(
      'Next result dependencies must be an object.',
      'next.dependencies'
    )
  );

  // Revoked Proxy as obligationIds
  const revokedIds = Proxy.revocable([], {});
  revokedIds.revoke();
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: revokedIds.proxy,
          },
        },
      }),
    deltaError(
      'next.obligationIds must be a string array.',
      'next.obligationIds'
    )
  );

  // Throwing getter on next.verdict
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          get verdict() {
            throw new Error('boom verdict');
          },
        },
      }),
    deltaError(
      'Next result verdict must be a valid KITE verdict.',
      'next.verdict'
    )
  );
});

test('reviewKiteDelta reports a revoked Proxy next on path next and rejects function dependencies', async () => {
  const { previous, next, delta } = await fixture();

  const revokedNext = Proxy.revocable({}, {});
  revokedNext.revoke();
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: revokedNext.proxy,
      }),
    deltaError('Next result must be an object.', 'next')
  );

  function fnDeps() {}
  fnDeps.obligationIds = [...next.dependencies.obligationIds];
  fnDeps.negativeCollections = [...next.dependencies.negativeCollections];
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: { ...next, dependencies: fnDeps },
      }),
    deltaError(
      'Next result dependencies must be an object.',
      'next.dependencies'
    )
  );
});

test('parseKiteCertificate and reviewKiteDelta read certificate.verdict and certificate list elements once', async () => {
  const { previous, next, delta } = await fixture();

  let verdictReads = 0;
  let itemReads = 0;
  const originalObligationId = previous.certificate.obligationIds[0];
  const singleReadObligationIds = [];
  Object.defineProperty(singleReadObligationIds, 0, {
    enumerable: true,
    configurable: true,
    get() {
      itemReads += 1;
      return itemReads === 1 ? originalObligationId : 'mutated-on-second-read';
    },
  });
  for (let i = 1; i < previous.certificate.obligationIds.length; i += 1) {
    singleReadObligationIds[i] = previous.certificate.obligationIds[i];
  }

  const cert = {
    ...previous.certificate,
    obligationIds: singleReadObligationIds,
  };
  Object.defineProperty(cert, 'verdict', {
    enumerable: true,
    configurable: true,
    get() {
      verdictReads += 1;
      return verdictReads === 1
        ? previous.certificate.verdict
        : 'BOUND_EXCEEDED';
    },
  });

  const result = reviewKiteDelta({
    certificate: cert,
    delta,
    next,
  });
  assert.equal(verdictReads, 1);
  assert.equal(itemReads, 1);
  assert.deepEqual(result, {
    invalidated: false,
    verdict: previous.verdict,
    fullVerdict: next.verdict,
    same: previous.verdict === next.verdict,
  });
});

test('reviewKiteDelta reads a shared array once across next.dependencies fields and rejects inconsistent expectations', async () => {
  const { previous, next, delta } = await fixture();
  let reads = 0;
  const shared = [];
  shared.length = 1;
  Object.defineProperty(shared, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'a' : 'b';
    },
  });

  const cert = {
    ...previous.certificate,
    obligationIds: ['a'],
    negativeCollections: ['b'],
  };
  const aliasedNext = {
    ...next,
    dependencies: {
      ...next.dependencies,
      obligationIds: shared,
      negativeCollections: shared,
    },
  };

  assert.throws(
    () => reviewKiteDelta({ certificate: cert, delta, next: aliasedNext }),
    (error) => {
      assert.equal(error?.code, 'KITE_DELTA_INVALID');
      assert.equal(error?.path, 'next.negativeCollections');
      return true;
    }
  );
  assert.equal(reads, 1);
});

test('reviewKiteDelta reads a shared array once across certificate and next.dependencies', async () => {
  const { previous, next, delta } = await fixture();
  let reads = 0;
  const shared = [];
  shared.length = 1;
  Object.defineProperty(shared, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'ob:shared' : 'ob:mutated';
    },
  });

  const cert = {
    ...previous.certificate,
    obligationIds: shared,
  };
  const aliasedNext = {
    ...next,
    dependencies: {
      ...next.dependencies,
      obligationIds: shared,
    },
  };

  const result = reviewKiteDelta({
    certificate: cert,
    delta,
    next: aliasedNext,
  });
  assert.equal(reads, 1);
  assert.equal(result.same, true);
});

test('reviewKiteDelta rejects an array carrying obligationIds and negativeCollections as next.dependencies', async () => {
  const { previous, next, delta } = await fixture();
  const arrayDeps = [];
  arrayDeps.obligationIds = [...next.dependencies.obligationIds];
  arrayDeps.negativeCollections = [...next.dependencies.negativeCollections];

  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: { ...next, dependencies: arrayDeps },
      }),
    (error) => {
      assert.equal(error?.code, 'KITE_DELTA_INVALID');
      assert.equal(error?.path, 'next.dependencies');
      return true;
    }
  );
});

test('reviewKiteDelta shares arrayCache with delta so an aliased array cannot flip invalidation', async () => {
  const { previous, next, delta } = await fixture();
  let reads = 0;
  const shared = [];
  const firstId = previous.certificate.obligationIds[0];
  Object.defineProperty(shared, '0', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? firstId : 'unrelated-obligation';
    },
  });
  shared.length = 1;

  const cert = {
    ...previous.certificate,
    obligationIds: shared,
  };
  const aliasedDelta = {
    ...delta,
    changedObligationIds: shared,
  };
  const aliasedNext = {
    ...next,
    dependencies: {
      ...next.dependencies,
      obligationIds: shared,
    },
  };

  const result = reviewKiteDelta({
    certificate: cert,
    delta: aliasedDelta,
    next: aliasedNext,
  });
  assert.equal(reads, 1);
  assert.equal(result.invalidated, true);
  assert.equal(result.verdict, aliasedNext.verdict);
  assert.equal(result.same, true);
});

test('reviewKiteDelta rejects a delta array whose Proxy length is not a valid array length', async () => {
  const { previous, next, delta } = await fixture();
  for (const forgedLength of [
    'exception.md',
    -0,
    -1,
    1.5,
    NaN,
    2 ** 32,
    Infinity,
  ]) {
    const forged = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') return forgedLength;
        return Reflect.get(target, key, receiver);
      },
    });
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta: { ...delta, retractedSources: forged },
          next,
        }),
      deltaError('Expected an array of strings.', 'delta.retractedSources'),
      `retractedSources length ${String(forgedLength)}`
    );
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta: { ...delta, changedObligationIds: forged },
          next,
        }),
      deltaError('Expected an array of tokens.', 'delta.changedObligationIds'),
      `changedObligationIds length ${String(forgedLength)}`
    );
  }
});

test('reviewKiteDelta fails immediately on a huge sparse delta array', async () => {
  const { previous, next, delta } = await fixture();
  const started = Date.now();
  let sparseProbes = 0;
  const trackedSparse = new Proxy(new Array(0xffffffff), {
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)) {
        sparseProbes += 1;
        if (Number(key) > 0) {
          throw new Error(`Forbidden sparse index probe: ${key}`);
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, retractedSources: trackedSparse },
        next,
      }),
    deltaError(
      'Source names must be short and unique.',
      'delta.retractedSources'
    )
  );
  assert.equal(sparseProbes, 1);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, insertedCollections: new Array(0xffffffff) },
        next,
      }),
    deltaError('Tokens must be short and unique.', 'delta.insertedCollections')
  );
  const sparseWithHole = ['calendar.md', , 'notes.md'];
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, retractedSources: sparseWithHole },
        next,
      }),
    deltaError(
      'Source names must be short and unique.',
      'delta.retractedSources'
    )
  );
  assert.ok(
    Date.now() - started < 5000,
    'huge sparse arrays must fail in O(1)'
  );
});

test('reviewKiteDelta rejects a delta Proxy whose keys change between reads', async () => {
  const { previous, next, delta } = await fixture();
  const fieldsMessage =
    'Delta fields are format, fromStateRoot, toStateRoot, retractedSources, insertedCollections, and changedObligationIds.';

  // ownKeys returns [] on the first Object.keys call, then the six valid keys.
  let ownKeysCalls = 0;
  let propReads = 0;
  const switching = new Proxy(
    { ...delta },
    {
      ownKeys(target) {
        ownKeysCalls += 1;
        return ownKeysCalls === 1 ? [] : Reflect.ownKeys(target);
      },
      get(target, key, receiver) {
        propReads += 1;
        return Reflect.get(target, key, receiver);
      },
    }
  );
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: switching,
        next,
      }),
    deltaError(fieldsMessage, 'delta')
  );
  assert.equal(ownKeysCalls, 1, 'delta keys must be observed only once');
  assert.equal(propReads, 0, 'a mismatched delta must not be read again');

  // Same trick, with changedObligationIds aliased to a stateful getter array
  // shared with certificate.obligationIds: invalidation must never flip.
  let reads = 0;
  const shared = [];
  const firstId = previous.certificate.obligationIds[0];
  Object.defineProperty(shared, '0', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? firstId : 'unrelated-obligation';
    },
  });
  shared.length = 1;
  let calls = 0;
  const aliased = new Proxy(
    { ...delta, changedObligationIds: shared },
    {
      ownKeys(target) {
        calls += 1;
        return calls === 1 ? [] : Reflect.ownKeys(target);
      },
    }
  );
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: { ...previous.certificate, obligationIds: shared },
        delta: aliased,
        next,
      }),
    deltaError(fieldsMessage, 'delta')
  );
  assert.equal(calls, 1);

  // Stable mismatched key sets keep main's error, including a __proto__ key
  // and extra keys, and the observed keys are never read.
  for (const bad of [
    { ...delta, extra: 1 },
    (() => {
      const { toStateRoot, ...rest } = delta;
      return rest;
    })(),
    Object.defineProperty({ ...delta, extra: 1 }, '__proto__', {
      value: {},
      enumerable: true,
      configurable: true,
      writable: true,
    }),
  ]) {
    assert.throws(
      () =>
        reviewKiteDelta({
          certificate: previous.certificate,
          delta: bad,
          next,
        }),
      deltaError(fieldsMessage, 'delta')
    );
  }
});

test('reviewKiteDelta fails immediately on a dense virtual Proxy delta array', async () => {
  const { previous, next, delta } = await fixture();
  const makeDense = (element, maxAllowedIndex) => {
    const accessed = new Set();
    let getReads = 0;
    let descriptorReads = 0;
    const proxy = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') return 0xffffffff;
        if (typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)) {
          const idx = Number(key);
          if (idx > maxAllowedIndex) {
            throw new Error(`Forbidden dense index read: ${key}`);
          }
          getReads += 1;
          accessed.add(idx);
          return typeof element === 'function' ? element(idx) : element;
        }
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        if (typeof key === 'string' && /^(0|[1-9][0-9]*)$/.test(key)) {
          const idx = Number(key);
          if (idx > maxAllowedIndex) {
            throw new Error(`Forbidden dense descriptor probe: ${key}`);
          }
          descriptorReads += 1;
          accessed.add(idx);
          return {
            value: typeof element === 'function' ? element(idx) : element,
            enumerable: true,
            configurable: true,
            writable: true,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    return {
      proxy,
      accessed,
      get getReads() {
        return getReads;
      },
      get descriptorReads() {
        return descriptorReads;
      },
    };
  };
  const started = Date.now();
  const d1 = makeDense('', 0);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, retractedSources: d1.proxy },
        next,
      }),
    deltaError(
      'Source names must be short and unique.',
      'delta.retractedSources'
    )
  );
  assert.equal(d1.accessed.size, 1);
  assert.equal(d1.descriptorReads, 1);
  assert.equal(d1.getReads, 0);
  const d2 = makeDense('Bad Token', 0);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, changedObligationIds: d2.proxy },
        next,
      }),
    deltaError('Tokens must be short and unique.', 'delta.changedObligationIds')
  );
  assert.equal(d2.accessed.size, 1);
  assert.equal(d2.descriptorReads, 1);
  assert.equal(d2.getReads, 0);
  // A duplicate first repeated at index 1 also stops there.
  const d3 = makeDense('notes', 1);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta: { ...delta, insertedCollections: d3.proxy },
        next,
      }),
    deltaError('Tokens must be short and unique.', 'delta.insertedCollections')
  );
  assert.equal(d3.accessed.size, 2);
  assert.equal(d3.descriptorReads, 2);
  assert.equal(d3.getReads, 0);
  assert.ok(Date.now() - started < 5000, 'dense virtual arrays must fail fast');
  // Valid unique elements are still copied and accepted in full.
  const result = reviewKiteDelta({
    certificate: previous.certificate,
    delta: {
      ...delta,
      retractedSources: ['calendar.md', 'notes.md'],
      changedObligationIds: ['policy', 'approval'],
    },
    next,
  });
  assert.equal(result.invalidated, true);
});

test('reviewKiteDelta reads obligationIds and negativeCollections once when certificate and next.dependencies are the same object', async () => {
  const { previous, next, delta } = await fixture();
  const baseline = reviewKiteDelta({
    certificate: previous.certificate,
    delta,
    next,
  });
  let obligationReads = 0;
  let negativeReads = 0;
  const shared = { ...previous.certificate };
  Object.defineProperty(shared, 'obligationIds', {
    enumerable: true,
    configurable: true,
    get() {
      obligationReads += 1;
      return obligationReads === 1
        ? [...previous.certificate.obligationIds]
        : ['unexpected-second-read'];
    },
  });
  Object.defineProperty(shared, 'negativeCollections', {
    enumerable: true,
    configurable: true,
    get() {
      negativeReads += 1;
      return negativeReads === 1
        ? [...previous.certificate.negativeCollections]
        : ['unexpected-second-read'];
    },
  });
  const sharedNext = {
    ...next,
    dependencies: shared,
  };
  const actual = reviewKiteDelta({
    certificate: shared,
    delta,
    next: sharedNext,
  });
  assert.equal(obligationReads, 1);
  assert.equal(negativeReads, 1);
  assert.deepEqual(actual, baseline);

  // A separate dependencies object with diverging lists is still rejected.
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: ['divergent-obligation'],
          },
        },
      }),
    deltaError(
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    )
  );
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            negativeCollections: ['divergent-collection'],
          },
        },
      }),
    deltaError(
      'Next result uses different negative collections than the certificate.',
      'next.negativeCollections'
    )
  );
});

test('parseKiteCertificate and reviewKiteDelta reject -0 Proxy length and convert throwing certificate list getters into KiteError', async () => {
  const { previous, next, delta } = await fixture();
  const negZeroArray = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') return -0;
      return Reflect.get(target, key, receiver);
    },
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: {
          ...previous.certificate,
          negativeCollections: negZeroArray,
        },
        delta,
        next,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate.negativeCollections'
  );
  // Unconditionally exercise empty negativeCollections so -0 length is always tested.
  let negZeroNextChecked = false;
  assert.throws(
    () => {
      negZeroNextChecked = true;
      return reviewKiteDelta({
        certificate: {
          ...previous.certificate,
          negativeCollections: [],
        },
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            negativeCollections: negZeroArray,
          },
        },
      });
    },
    deltaError(
      'next.negativeCollections must be a string array.',
      'next.negativeCollections'
    )
  );
  assert.equal(negZeroNextChecked, true);
  const throwingList = ['ok'];
  Object.defineProperty(throwingList, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom inside certificate list');
    },
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: { ...previous.certificate, obligationIds: throwingList },
        delta,
        next,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate.obligationIds'
  );
});

test('reviewKiteDelta prevents K1 TOCTOU between array index presence and value on unstable Proxy', async () => {
  const { previous, next, delta } = await fixture();
  const realObligationId = previous.certificate.obligationIds[0];

  // Case 1: own element diverges from certificate, while inherited prototype
  // getter matches. A Proxy deletes the configurable index when probed for
  // its descriptor; the slot read must use the captured own descriptor and
  // never touch the inherited prototype getter.
  let inheritedReads1 = 0;
  const proto1 = Object.create(Array.prototype);
  Object.defineProperty(proto1, 0, {
    enumerable: true,
    configurable: true,
    get() {
      inheritedReads1 += 1;
      return realObligationId;
    },
  });
  const target1 = [
    'divergent-obligation',
    ...previous.certificate.obligationIds.slice(1),
  ];
  Object.setPrototypeOf(target1, proto1);
  const proxy1 = new Proxy(target1, {
    getOwnPropertyDescriptor(target, key) {
      const desc = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') {
        delete target[0];
      }
      return desc;
    },
  });
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: previous.certificate,
        delta,
        next: {
          ...next,
          dependencies: {
            ...next.dependencies,
            obligationIds: proxy1,
          },
        },
      }),
    deltaError(
      'Next result checks different obligations than the certificate.',
      'next.obligationIds'
    )
  );
  assert.equal(inheritedReads1, 0);

  // Case 2: changedObligationIds owns ['approval'] while local prototype
  // exposes an unrelated token. Deleting index 0 during descriptor probe must
  // still use the captured own value ('approval') and never read the prototype.
  let inheritedReads2 = 0;
  const proto2 = Object.create(Array.prototype);
  Object.defineProperty(proto2, 0, {
    enumerable: true,
    configurable: true,
    get() {
      inheritedReads2 += 1;
      return 'unrelated';
    },
  });
  const target2 = ['approval'];
  Object.setPrototypeOf(target2, proto2);
  const proxy2 = new Proxy(target2, {
    getOwnPropertyDescriptor(target, key) {
      const desc = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === '0') {
        delete target[0];
      }
      return desc;
    },
  });
  const control = reviewKiteDelta({
    certificate: previous.certificate,
    delta: { ...delta, changedObligationIds: ['approval'] },
    next,
  });
  const actual = reviewKiteDelta({
    certificate: previous.certificate,
    delta: { ...delta, changedObligationIds: proxy2 },
    next,
  });
  assert.equal(inheritedReads2, 0);
  assert.deepEqual(actual, control);
  assert.equal(actual.invalidated, true);
});

test('reviewKiteDelta captures own delta descriptors before invoking getters (K2)', async () => {
  const { previous, next, delta } = await fixture();
  let protoReads = 0;
  const proto = {};
  Object.defineProperty(proto, 'changedObligationIds', {
    enumerable: true,
    configurable: true,
    get() {
      protoReads += 1;
      return [];
    },
  });
  const mutableDelta = Object.create(proto);
  Object.defineProperty(mutableDelta, 'format', {
    enumerable: true,
    configurable: true,
    get() {
      delete mutableDelta.changedObligationIds;
      return delta.format;
    },
  });
  mutableDelta.fromStateRoot = delta.fromStateRoot;
  mutableDelta.toStateRoot = delta.toStateRoot;
  mutableDelta.retractedSources = delta.retractedSources;
  mutableDelta.insertedCollections = delta.insertedCollections;
  Object.defineProperty(mutableDelta, 'changedObligationIds', {
    value: ['approval'],
    enumerable: true,
    configurable: true,
    writable: true,
  });

  const control = reviewKiteDelta({
    certificate: previous.certificate,
    delta: { ...delta, changedObligationIds: ['approval'] },
    next,
  });
  const actual = reviewKiteDelta({
    certificate: previous.certificate,
    delta: mutableDelta,
    next,
  });
  assert.equal(protoReads, 0);
  assert.deepEqual(actual, control);
  assert.equal(actual.invalidated, true);
});

test('parseKiteCertificate rejects comma-joined key spoofing with 17 enumerable keys (K3)', async () => {
  const { previous, next, delta } = await fixture();
  const spoofed = { ...previous.certificate };
  const neg = spoofed.negativeCollections;
  const obl = spoofed.obligationIds;
  delete spoofed.negativeCollections;
  delete spoofed.obligationIds;
  Object.defineProperty(spoofed, 'negativeCollections', {
    value: neg,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(spoofed, 'obligationIds', {
    value: obl,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  spoofed['negativeCollections,obligationIds'] = 'spoof';
  assert.equal(Object.keys(spoofed).length, 17);
  assert.throws(
    () =>
      reviewKiteDelta({
        certificate: spoofed,
        delta,
        next,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate'
  );
});

test('reviewKiteDelta queries ownKeys and getOwnPropertyDescriptor at most once per key on certificate and delta (single-pass, immune to 2nd-call descriptor TOCTOU)', async () => {
  const { previous, next, delta } = await fixture();
  const sym = Symbol('ignored-symbol');

  const wrapSinglePass = (source, label) => {
    const base = { ...source, [sym]: 'hidden' };
    let ownKeysCalls = 0;
    const descCalls = new Map();
    const proxy = new Proxy(base, {
      ownKeys(target) {
        ownKeysCalls += 1;
        return Reflect.ownKeys(target);
      },
      getOwnPropertyDescriptor(target, prop) {
        const count = (descCalls.get(prop) ?? 0) + 1;
        descCalls.set(prop, count);
        if (count > 1) {
          // Adversarial 2nd-call TOCTOU: return a poisoned getter or throw
          return {
            enumerable: true,
            configurable: true,
            get() {
              throw new Error(
                `TOCTOU 2nd descriptor call on ${label}.${String(prop)}`
              );
            },
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    return {
      proxy,
      get ownKeysCalls() {
        return ownKeysCalls;
      },
      descCalls,
    };
  };

  const certWrap = wrapSinglePass(previous.certificate, 'certificate');
  const deltaWrap = wrapSinglePass(delta, 'delta');

  const control = reviewKiteDelta({
    certificate: previous.certificate,
    delta,
    next,
  });
  const actual = reviewKiteDelta({
    certificate: certWrap.proxy,
    delta: deltaWrap.proxy,
    next,
  });

  assert.deepEqual(actual, control);
  assert.equal(certWrap.ownKeysCalls, 1);
  assert.equal(deltaWrap.ownKeysCalls, 1);
  assert.equal(certWrap.descCalls.get(sym), undefined);
  assert.equal(deltaWrap.descCalls.get(sym), undefined);
  for (const key of Object.keys(previous.certificate)) {
    assert.equal(
      certWrap.descCalls.get(key),
      1,
      `certificate.${key} descriptor must be queried exactly once`
    );
  }
  for (const key of Object.keys(delta)) {
    assert.equal(
      deltaWrap.descCalls.get(key),
      1,
      `delta.${key} descriptor must be queried exactly once`
    );
  }
});

test('parseKiteCertificate directly rejects comma-joined 17-key spoofing, -0 Proxy length, sparse arrays, throwing getters, and revoked Proxy', async () => {
  const { previous } = await fixture();

  // Direct K3 comma-joined 17-key spoofing
  const spoofed = { ...previous.certificate };
  delete spoofed.negativeCollections;
  delete spoofed.obligationIds;
  spoofed['negativeCollections,obligationIds'] = ['x'];
  assert.equal(Object.keys(spoofed).length, 17);
  assert.throws(
    () => parseKiteCertificate(spoofed),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate'
  );

  // Direct -0 Proxy length
  const negZeroArray = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      parseKiteCertificate({
        ...previous.certificate,
        negativeCollections: negZeroArray,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate.negativeCollections'
  );

  // Direct sparse array
  const sparse = new Array(previous.certificate.obligationIds.length);
  assert.throws(
    () =>
      parseKiteCertificate({
        ...previous.certificate,
        obligationIds: sparse,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate.obligationIds'
  );

  // Direct throwing getter inside list
  const throwingList = ['ok'];
  Object.defineProperty(throwingList, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('boom direct cert');
    },
  });
  assert.throws(
    () =>
      parseKiteCertificate({
        ...previous.certificate,
        obligationIds: throwingList,
      }),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate.obligationIds'
  );

  // Direct revoked Proxy
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(
    () => parseKiteCertificate(rev.proxy),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_CERTIFICATE_MISMATCH' &&
      error.path === 'certificate'
  );
});

test('reviewKiteDelta reads next.verdict once on both quiet and invalidating deltas', async () => {
  const { previous, next, delta } = await fixture();

  // Quiet delta (invalidated: false)
  let quietReads = 0;
  const quietNext = { ...next };
  Object.defineProperty(quietNext, 'verdict', {
    enumerable: true,
    configurable: true,
    get() {
      quietReads += 1;
      return next.verdict;
    },
  });
  const quietResult = reviewKiteDelta({
    certificate: previous.certificate,
    delta,
    next: quietNext,
  });
  assert.equal(quietReads, 1);
  assert.deepEqual(quietResult, {
    invalidated: false,
    verdict: previous.verdict,
    fullVerdict: next.verdict,
    same: previous.verdict === next.verdict,
  });

  // Invalidating delta (invalidated: true)
  let invalidatingReads = 0;
  const invalidatingNext = { ...next };
  Object.defineProperty(invalidatingNext, 'verdict', {
    enumerable: true,
    configurable: true,
    get() {
      invalidatingReads += 1;
      return 'UNDERDETERMINED';
    },
  });
  const invalidatingDelta = {
    ...delta,
    changedObligationIds: [previous.certificate.obligationIds[0]],
  };
  const invalidatingResult = reviewKiteDelta({
    certificate: previous.certificate,
    delta: invalidatingDelta,
    next: invalidatingNext,
  });
  assert.equal(invalidatingReads, 1);
  assert.deepEqual(invalidatingResult, {
    invalidated: true,
    verdict: 'UNDERDETERMINED',
    fullVerdict: 'UNDERDETERMINED',
    same: true,
  });
});
