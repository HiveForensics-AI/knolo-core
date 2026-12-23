import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClaimGraph } from '../dist/graph/build_claim_graph.js';

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedWeakRef = Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields);
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, strippedWeakRef, revoked.proxy];
}

test('buildClaimGraph rejects exotic built-ins, invalid maxEdgesPerDoc, sparse docs, and mid-snapshot mutation', () => {
  const validDoc = { id: 'doc1', text: 'Knolo is a deterministic knowledge pack.' };

  for (const badOpts of [...makeExotics({ maxEdgesPerDoc: 10 }), null, [], Object.create({ maxEdgesPerDoc: 10 })]) {
    assert.throws(() => buildClaimGraph([validDoc], badOpts), TypeError);
  }
  for (const badDoc of [...makeExotics(validDoc), null, Object.create(validDoc)]) {
    assert.throws(() => buildClaimGraph([badDoc]), TypeError);
  }
  for (const badMax of [0, -0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '5']) {
    assert.throws(() => buildClaimGraph([validDoc], { maxEdgesPerDoc: badMax }), RangeError);
  }

  const localProto = Object.create(Array.prototype);
  localProto[1] = validDoc;
  const sparse = Object.setPrototypeOf([validDoc, ,], localProto);
  assert.throws(() => buildClaimGraph(sparse), /dense/i);

  const mutDocs = [{ id: 'a', text: 'Knolo is fast.' }, { id: 'b', text: 'V5 is strict.' }];
  Object.defineProperty(mutDocs[0], 'text', {
    enumerable: true,
    get() {
      mutDocs.length = 1;
      return 'Knolo is fast.';
    },
  });
  assert.throws(() => buildClaimGraph(mutDocs), /mutated/i);
});

test('buildClaimGraph snapshots doc.text once and bounds heading sentence extraction linearly', () => {
  let textReads = 0;
  const doc = { id: 'd1' };
  Object.defineProperty(doc, 'text', {
    enumerable: true,
    get() {
      textReads += 1;
      return textReads === 1
        ? '# Knolo\nKnolo is deterministic. See [Spec](spec.md) and [[Core]].'
        : 'tampered';
    },
  });
  const graph = buildClaimGraph([doc]);
  assert.equal(textReads, 1);
  assert.ok(graph.edges.length >= 3);

  // Many headings in a single document must complete quickly (bounded per-heading window).
  const manyHeadings = Array.from(
    { length: 2000 },
    (_, i) => `# Heading ${i}\nTerm ${i} is documented here.\n`
  ).join('\n');
  const started = Date.now();
  const largeGraph = buildClaimGraph([{ id: 'big', text: manyHeadings }], {
    maxEdgesPerDoc: 50,
  });
  assert.ok(Date.now() - started < 5_000);
  assert.equal(largeGraph.edges.length, 50);
});
