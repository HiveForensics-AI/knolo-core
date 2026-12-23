import test from 'node:test';
import assert from 'node:assert/strict';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'doc',
        bytes: new TextEncoder().encode('query index hardening fixture'),
        meta: { id64: 9007199254740993n, small: 42 },
      },
      {
        kind: 'doc',
        bytes: new TextEncoder().encode('adjacent 64-bit integer fixture'),
        meta: { id64: 9007199254740992n, small: 7 },
      },
    ],
  });
}

test('query index functions fail closed on prototype-stripped exotic built-ins and revoked Proxy', () => {
  const image = makeImage();
  const index = createKnowledgeQueryIndexV5(image);
  const plan = { kind: 'doc', filters: [] };

  const revocable = Proxy.revocable(index, {});
  revocable.revoke();

  const exoticValues = [
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(new WeakMap(), null),
    Object.setPrototypeOf(new WeakSet(), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(/abc/, null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new String('x'), null),
    Object.setPrototypeOf(new Boolean(true), null),
    Object.setPrototypeOf(new ArrayBuffer(8), null),
    Object.setPrototypeOf(new DataView(new ArrayBuffer(8)), null),
    revocable.proxy,
  ];

  for (const exotic of exoticValues) {
    assert.throws(
      () => verifyKnowledgeQueryIndexV5(image, exotic),
      /Malformed V5 query index./
    );
    assert.throws(
      () => serializeKnowledgeQueryIndexV1(exotic),
      /Malformed V5 query index./
    );
    assert.throws(
      () => deserializeKnowledgeQueryIndexV1(exotic),
      /Malformed V5 query index bytes./
    );
    assert.throws(
      () => candidateObjectIdsForKnowledgeQueryIndexV1(exotic, plan),
      /Malformed V5 query index candidate inputs./
    );
    assert.throws(
      () => candidateObjectIdsForKnowledgeQueryIndexV1(index, exotic),
      /Malformed V5 query index candidate inputs./
    );
  }

  // Genuine null-prototype plain records remain accepted.
  const nullProtoPlan = Object.assign(Object.create(null), {
    kind: 'doc',
    filters: [],
  });
  const candidates = candidateObjectIdsForKnowledgeQueryIndexV1(index, nullProtoPlan);
  assert.equal(candidates.size, 2);
});

test('deserializeKnowledgeQueryIndexV1 ignores overridden Uint8Array Symbol.iterator and copies raw backing bytes', () => {
  const image = makeImage();
  const index = createKnowledgeQueryIndexV5(image);
  const bytes = serializeKnowledgeQueryIndexV1(index);

  // Tamper with [Symbol.iterator] on the Uint8Array instance.
  Object.defineProperty(bytes, Symbol.iterator, {
    value() {
      throw new Error('Symbol.iterator should not be invoked');
    },
    configurable: true,
  });

  const decoded = deserializeKnowledgeQueryIndexV1(bytes);
  assert.equal(decoded.indexRoot, index.indexRoot);
  verifyKnowledgeQueryIndexV5(image, decoded);
});

test('candidateObjectIdsForKnowledgeQueryIndexV1 distinguishes out-of-safe-range bigint filters without Number precision collision', () => {
  const image = makeImage();
  const index = createKnowledgeQueryIndexV5(image);

  // Inject a bogus unsupported:9007199254740992 posting to prove out-of-safe-range
  // bigint lookup does NOT fall back to lossy Number(value).
  const decoyId = 'sha256-' + 'f'.repeat(64);
  const mutatedIndex = {
    ...index,
    fieldPostings: {
      ...index.fieldPostings,
      '9:meta.id64|unsupported:9007199254740992': [decoyId],
    },
  };

  const hits993 = candidateObjectIdsForKnowledgeQueryIndexV1(mutatedIndex, {
    kind: 'doc',
    filters: [{ field: 'meta.id64', value: 9007199254740993n }],
  });
  assert.equal(hits993.size, 1);
  assert.equal(hits993.has(decoyId), false);

  const hits992 = candidateObjectIdsForKnowledgeQueryIndexV1(mutatedIndex, {
    kind: 'doc',
    filters: [{ field: 'meta.id64', value: 9007199254740992n }],
  });
  assert.equal(hits992.size, 1);
  assert.equal(hits992.has(decoyId), false);
  assert.notEqual([...hits993][0], [...hits992][0]);

  // Safe-range integer still matches both number and bigint forms.
  const hitsSafe = candidateObjectIdsForKnowledgeQueryIndexV1(index, {
    kind: 'doc',
    filters: [{ field: 'meta.small', value: 42 }],
  });
  assert.equal(hitsSafe.size, 1);
});
