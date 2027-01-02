import assert from 'node:assert/strict';
import test from 'node:test';
import {
  artifactFromClaims,
  claimsFromModel,
  cleanAlias,
  relationCounts,
} from '../src/compile.mjs';
import { selfTestGeneralization } from '../src/selftest.mjs';

const tokenize = (text) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((term) => ({ term }));

test('claimsFromModel and cleanAlias guard non-array aliases, negative/-0 indices, and non-string inputs', () => {
  assert.equal(cleanAlias(null, tokenize), null);
  assert.equal(cleanAlias(42, tokenize), null);
  assert.throws(() => cleanAlias('room', null), TypeError);

  assert.equal(claimsFromModel(null, tokenize), null);
  assert.throws(() => claimsFromModel('{}', null), TypeError);

  const parsed = claimsFromModel(
    JSON.stringify({
      claims: [
        { index: -1, entity: 'room', action: 'end', relation: 'prohibits' },
        {
          index: 0,
          entity: 'room',
          action: 'end',
          relation: 'prohibits',
          entityAliases: 123,
          actionAliases: 'not-an-array',
        },
      ],
    }),
    tokenize
  );
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].entityAliases, ['room']);
  assert.deepEqual(parsed[0].actionAliases, ['end']);

  const negZero = claimsFromModel(
    '{"claims":[{"index":-0,"entity":"room","action":"end","relation":"prohibits"}]}',
    tokenize
  );
  assert.deepEqual(negZero, []);
});

test('relationCounts avoids prototype collisions and rejects revoked proxies or stripped exotics', () => {
  const counts = relationCounts({
    edges: [
      { relation: 'toString' },
      { relation: 'constructor' },
      { relation: '__proto__' },
      { relation: 'toString' },
    ],
  });
  assert.equal(counts.toString, 2);
  assert.equal(counts.constructor, 1);
  assert.equal(Object.hasOwn(counts, '__proto__'), true);
  assert.equal(counts['__proto__'], 1);
  assert.equal(Object.getPrototypeOf(counts), Object.prototype);

  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(() => relationCounts(rev.proxy), TypeError);
  assert.throws(() => artifactFromClaims(rev.proxy), TypeError);

  const sparse = [];
  sparse[10_000_000] = {};
  const t0 = performance.now();
  assert.throws(() => artifactFromClaims(sparse), RangeError);
  assert.ok(performance.now() - t0 < 50);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => artifactFromClaims(mutLen), TypeError);

  const rej = Promise.reject(new Error('handled'));
  rej.catch(() => {});
  for (const ex of [
    new Error('x'),
    new EventTarget(),
    new Headers(),
    new FormData(),
    new Intl.Segmenter(),
    new Intl.DisplayNames(['en'], { type: 'language' }),
    new WeakRef({}),
    new Map().entries(),
    new Set().values(),
    rej,
  ]) {
    Object.setPrototypeOf(ex, Object.prototype);
    ex.edges = [];
    assert.throws(() => relationCounts(ex), TypeError);
    Object.setPrototypeOf(ex, null);
    assert.throws(() => relationCounts(ex), TypeError);
  }
});

test('artifactFromClaims uses code-unit sort and preserves generalization selftest', () => {
  const artifact = artifactFromClaims([
    {
      id: 'b',
      docId: 'd2',
      entity: 'lantern',
      action: 'end',
      relation: 'prohibits',
      entityAliases: ['lantern'],
      actionAliases: ['end'],
      surfaceEntity: ['lantern'],
      surfaceAction: ['end'],
    },
    {
      id: 'A',
      docId: 'd1',
      entity: 'lantern',
      action: 'end',
      relation: 'prohibits',
      entityAliases: ['lantern'],
      actionAliases: ['end'],
      surfaceEntity: ['lantern'],
      surfaceAction: ['end'],
    },
  ]);
  assert.deepEqual(
    artifact.claims.map((c) => c.id),
    ['A', 'b']
  );
  selfTestGeneralization(tokenize);
});
