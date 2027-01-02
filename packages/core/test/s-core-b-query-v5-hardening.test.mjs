import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    actor: 's-core-b-query-v5',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Alpha policy document for query testing.'
        ),
        meta: { source: 'alpha.txt', rank: 1 },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Beta policy document for query testing.'
        ),
        meta: { source: 'beta.txt', rank: 2 },
      },
    ],
  });
}

test('queryKnowledgeImageV5 and verifyKnowledgeQueryResultV5 reject exotic built-ins, unsupported fields, huge sparse arrays, and invalid joins', () => {
  const image = makeImage();
  const basePlan = parseKnowledgeQueryV5('FROM chunk LIMIT 10');
  const validResult = queryKnowledgeImageV5(image, basePlan);
  verifyKnowledgeQueryResultV5(image, validResult);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    Object.assign(exotic, basePlan);
    assert.throws(() => queryKnowledgeImageV5(image, exotic));

    const exoticResult = Object.setPrototypeOf(new Error('r'), null);
    Object.defineProperty(exoticResult, Symbol.toStringTag, {
      value: 'Object',
    });
    Object.assign(exoticResult, validResult);
    assert.throws(() => verifyKnowledgeQueryResultV5(image, exoticResult));
  }

  // Unsupported orderBy field rejected
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      orderBy: { field: '__proto__', direction: 'asc' },
    })
  );

  // Invalid filter field / non-finite value / sparse filters rejected; -0 remains accepted
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      filters: [{ field: 'evil.field', op: '=', value: 'x' }],
    })
  );
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      filters: [{ field: 'meta.rank', op: '=', value: Number.NaN }],
    })
  );
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      filters: [
        { field: 'meta.rank', op: '=', value: Number.POSITIVE_INFINITY },
      ],
    })
  );
  const parsedNegZero = parseKnowledgeQueryV5(
    'FROM chunk WHERE meta.rank = -0 LIMIT 10'
  );
  assert.equal(Object.is(parsedNegZero.filters[0].value, -0), true);
  const negZeroFromParsed = queryKnowledgeImageV5(image, parsedNegZero);
  verifyKnowledgeQueryResultV5(image, negZeroFromParsed);
  const negZeroDirect = queryKnowledgeImageV5(image, {
    ...basePlan,
    filters: [{ field: 'meta.rank', op: '=', value: -0 }],
  });
  verifyKnowledgeQueryResultV5(image, negZeroDirect);
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      filters: new Array(10_000_000),
    })
  );
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        ...basePlan,
        filters: revokedArr.proxy,
      }),
    /Malformed V5 query plan/
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryResultV5(image, {
        ...validResult,
        hits: revokedArr.proxy,
      }),
    /Malformed V5 query result hits/
  );

  // Invalid joins (non-array, >4 clauses, unsupported field, sparse) rejected
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      joins: 'not-an-array',
    })
  );
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      joins: Array.from({ length: 5 }, () => ({
        kind: 'chunk',
        leftField: 'id',
        rightField: 'id',
      })),
    })
  );
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      joins: [{ kind: 'chunk', leftField: 'bad', rightField: 'id' }],
    })
  );
  assert.throws(() =>
    queryKnowledgeImageV5(image, {
      ...basePlan,
      joins: new Array(10_000_000),
    })
  );

  // Sparse hits or exotic hit in verifyKnowledgeQueryResultV5 rejected
  assert.throws(() =>
    verifyKnowledgeQueryResultV5(image, {
      ...validResult,
      hits: new Array(10_000_000),
    })
  );
  assert.throws(() =>
    verifyKnowledgeQueryResultV5(image, {
      ...validResult,
      hits: [strippedError],
    })
  );
});

test('verifyKnowledgeQueryResultV5 reads fields once via own properties only', () => {
  const image = makeImage();
  const validResult = queryKnowledgeImageV5(image, 'FROM chunk LIMIT 10');

  // Inherited stateRoot / planRoot rejected
  const inherited = Object.create(validResult);
  assert.throws(() => verifyKnowledgeQueryResultV5(image, inherited));

  // Single-read check on planRoot getter
  let reads = 0;
  const withGetter = { ...validResult };
  Object.defineProperty(withGetter, 'planRoot', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? validResult.planRoot : 'sha256-' + '0'.repeat(64);
    },
  });
  verifyKnowledgeQueryResultV5(image, withGetter);
  assert.equal(reads, 1);
});

test('isKnowledgeImage, ownField, and orderBy validation fail closed on revoked Proxy and single-read orderBy fields', () => {
  const image = makeImage();
  const basePlan = parseKnowledgeQueryV5('FROM chunk LIMIT 10');
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  // Revoked Proxy image input must not throw raw Proxy 'has' trap TypeError from isKnowledgeImage
  assert.throws(
    () => queryKnowledgeImageV5(revoked, basePlan),
    (err) => err instanceof Error && !/Cannot perform 'has'/.test(err.message)
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryResultV5(
        revoked,
        queryKnowledgeImageV5(image, basePlan)
      ),
    (err) => err instanceof Error && !/Cannot perform 'has'/.test(err.message)
  );

  // checkPlan reads orderBy.field and orderBy.direction once each during validation
  let fieldReads = 0;
  let dirReads = 0;
  const orderBy = {};
  Object.defineProperty(orderBy, 'field', {
    enumerable: true,
    get() {
      fieldReads += 1;
      return fieldReads === 1 ? 'id' : 'bad-field';
    },
  });
  Object.defineProperty(orderBy, 'direction', {
    enumerable: true,
    get() {
      dirReads += 1;
      return dirReads === 1 ? 'desc' : 'invalid-dir';
    },
  });
  // Fail after orderBy check with non-PLAN_ERROR message so only checkPlan's orderBy reads execute
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        ...basePlan,
        orderBy,
        joins: Array.from({ length: 5 }, () => ({
          kind: 'chunk',
          leftField: 'id',
          rightField: 'id',
        })),
      }),
    /V5 EQL JOIN is limited to 4 clauses/
  );
  assert.equal(fieldReads, 1);
  assert.equal(dirReads, 1);

  // Throwing getter on plan property fails closed cleanly via ownField try/catch
  const throwingPlan = { ...basePlan };
  Object.defineProperty(throwingPlan, 'limit', {
    enumerable: true,
    get() {
      throw new TypeError('boom');
    },
  });
  assert.throws(
    () => queryKnowledgeImageV5(image, throwingPlan),
    /V5 query plan limit must be between 1 and 1000/
  );
});
