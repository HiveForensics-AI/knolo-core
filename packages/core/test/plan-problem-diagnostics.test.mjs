import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';
import { withPlanReason } from '../dist/plan_problem.js';

const basePlan = () => ({
  version: 1,
  source: 'knowledge-image-v5',
  kind: null,
  filters: [],
  search: null,
  limit: 10,
});

const throwPlan = () => {
  throw new Error('Malformed V5 query plan.');
};

const throwTextQuery = () => {
  throw new Error('Malformed V5 text query.');
};

const throwTerm = () => {
  throw new Error('Malformed V5 text query term.');
};

const image = createKnowledgeImageV5({
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Refund within 30 days'),
      meta: { year: 2026 },
    },
  ],
});

test('W6-BUG-05: rejects Date, Map, Error, class, and prototype-stripped exotics as plan objects', () => {
  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const strippedMap = Object.setPrototypeOf(new Map(), Object.prototype);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const taggedNull = Object.create(null);
  taggedNull[Symbol.toStringTag] = 'Object';
  class CustomPlan {
    version = 1;
    source = 'knowledge-image-v5';
    kind = null;
    filters = [];
    search = null;
  }

  for (const bad of [
    new Date(),
    new Map(),
    new Set(),
    new Error('err'),
    /abc/g,
    new CustomPlan(),
    strippedDate,
    strippedError,
    strippedMap,
    strippedWeakRef,
    strippedPromise,
    taggedNull,
  ]) {
    assert.throws(() => withPlanReason(bad, throwPlan), {
      message:
        'Malformed V5 query plan. It must be an EQL string or a plan object.',
    });
  }

  // End-to-end check through queryKnowledgeImageV5 for Date.
  assert.throws(() => queryKnowledgeImageV5(image, new Date()), {
    message:
      'Malformed V5 query plan. It must be an EQL string or a plan object.',
  });
});

test('W6-BUG-05: inherited prototype plans and nested records are rejected instead of dropping diagnostics', () => {
  const inheritedPlan = Object.create(basePlan());
  assert.throws(() => withPlanReason(inheritedPlan, throwPlan), {
    message:
      'Malformed V5 query plan. It must be an EQL string or a plan object.',
  });

  const inheritedOrderBy = {
    ...basePlan(),
    orderBy: Object.create({ field: 'id', direction: 'asc' }),
  };
  assert.throws(() => withPlanReason(inheritedOrderBy, throwPlan), {
    message:
      'Malformed V5 query plan. orderBy must be an object with field and direction.',
  });

  const inheritedTextQuery = {
    ...basePlan(),
    textQuery: Object.create({ mode: 'all', rank: 'id', terms: [] }),
  };
  assert.throws(() => withPlanReason(inheritedTextQuery, throwTextQuery), {
    message:
      'Malformed V5 text query. textQuery must be an object with mode, rank and terms.',
  });

  const inheritedTerm = {
    ...basePlan(),
    textQuery: {
      mode: 'all',
      rank: 'id',
      terms: [Object.create({ text: 'refund', phrase: false })],
    },
  };
  assert.throws(() => withPlanReason(inheritedTerm, throwTerm), {
    message:
      'Malformed V5 text query term. textQuery.terms[0] must be an object with text and phrase.',
  });
});

test('W6-BUG-05: accepts null-prototype plain records and reports own-field diagnostics', () => {
  const nullPlan = Object.assign(Object.create(null), basePlan(), {
    source: 'wrong-source',
  });
  assert.throws(() => withPlanReason(nullPlan, throwPlan), {
    message: 'Malformed V5 query plan. source must be "knowledge-image-v5".',
  });

  const nullTextQuery = Object.assign(Object.create(null), {
    mode: 'invalid',
    rank: 'id',
    terms: [],
  });
  const planWithNullTq = Object.assign(Object.create(null), basePlan(), {
    textQuery: nullTextQuery,
  });
  assert.throws(() => withPlanReason(planWithNullTq, throwTextQuery), {
    message:
      'Malformed V5 text query. textQuery.mode must be "all", "any" or "partial".',
  });
});

test('W6-BUG-05: detects sparse holes and bounds huge virtual Proxy textQuery.terms arrays', () => {
  const sparseAtZero = [];
  sparseAtZero[5_000_000] = { text: 'refund', phrase: false };
  const startSparse = Date.now();
  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: sparseAtZero },
        },
        throwTerm
      ),
    {
      message:
        'Malformed V5 text query term. textQuery.terms[0] must be an object with text and phrase.',
    }
  );
  assert.ok(Date.now() - startSparse < 1000, 'sparse hole check must be fast');

  const sparseAfterValid = [{ text: 'refund', phrase: false }];
  sparseAfterValid[5_000_000] = { text: 'late', phrase: false };
  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: sparseAfterValid },
        },
        throwTerm
      ),
    {
      message:
        'Malformed V5 text query term. textQuery.terms[1] must be an object with text and phrase.',
    }
  );

  // Huge virtual Proxy array returning valid terms for every index must be bounded.
  const validTerm = { text: 'refund', phrase: false };
  let gets = 0;
  const hugeProxyTerms = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        gets += 1;
        return validTerm;
      }
      return Reflect.get(target, prop, receiver);
    },
    getOwnPropertyDescriptor(target, prop) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        return {
          configurable: true,
          enumerable: true,
          writable: false,
          value: validTerm,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  const startProxy = Date.now();
  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: hugeProxyTerms },
        },
        throwTerm
      ),
    { message: 'Malformed V5 text query term.' }
  );
  assert.ok(
    Date.now() - startProxy < 1000,
    'virtual huge Proxy must be bounded'
  );
  assert.ok(gets <= 10_000, `expected bounded reads, got ${gets}`);

  // Proxy returning -0 for terms.length must be rejected cleanly.
  const negZeroTerms = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: negZeroTerms },
        },
        throwTextQuery
      ),
    {
      message: 'Malformed V5 text query. textQuery.terms must be an array.',
    }
  );
});

test('W6-BUG-05: handles revoked Proxies and single-read getters without crashing', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.throws(() => withPlanReason(revoked, throwPlan), {
    message:
      'Malformed V5 query plan. It must be an EQL string or a plan object.',
  });

  assert.throws(
    () => withPlanReason({ ...basePlan(), filters: revoked }, throwPlan),
    {
      message:
        'Malformed V5 query plan. filters must be an array, which can be empty.',
    }
  );

  assert.throws(
    () => withPlanReason({ ...basePlan(), orderBy: revoked }, throwPlan),
    {
      message:
        'Malformed V5 query plan. orderBy must be an object with field and direction.',
    }
  );

  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: revoked },
        },
        throwTextQuery
      ),
    {
      message: 'Malformed V5 text query. textQuery.terms must be an array.',
    }
  );

  assert.throws(
    () =>
      withPlanReason(
        {
          ...basePlan(),
          textQuery: { mode: 'all', rank: 'id', terms: [revoked] },
        },
        throwTerm
      ),
    {
      message:
        'Malformed V5 text query term. textQuery.terms[0] must be an object with text and phrase.',
    }
  );

  // Single-read snapshot: getter on search is read at most once.
  let searchReads = 0;
  const singleReadPlan = basePlan();
  Object.defineProperty(singleReadPlan, 'search', {
    enumerable: true,
    get() {
      searchReads += 1;
      return searchReads === 1 ? '' : 'valid';
    },
  });
  assert.throws(() => withPlanReason(singleReadPlan, throwPlan), {
    message:
      'Malformed V5 query plan. search must be a non-empty string, or null.',
  });
  assert.equal(searchReads, 1);

  // Throwing getter keeps original error cleanly.
  const throwingPlan = basePlan();
  Object.defineProperty(throwingPlan, 'source', {
    enumerable: true,
    get() {
      throw new Error('unreadable');
    },
  });
  assert.throws(() => withPlanReason(throwingPlan, throwPlan), {
    message: 'Malformed V5 query plan.',
  });
});
