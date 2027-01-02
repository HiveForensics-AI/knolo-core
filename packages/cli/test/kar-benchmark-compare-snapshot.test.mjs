import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePasses } from '../bin/kar-benchmark.mjs';

test('comparePasses reads pass metadata, items, and requirements once (getter TOCTOU)', () => {
  let itemsReads = 0;
  let itemReads = 0;
  let reqReads = 0;
  let evidenceReads = 0;
  let docReads = 0;
  let roleReads = 0;
  let reviewerReads = 0;

  const item = {};
  Object.defineProperty(item, 'evidenceId', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return evidenceReads === 1 ? 'ev-1' : 'ev-2';
    },
  });
  Object.defineProperty(item, 'relation', {
    enumerable: true,
    value: 'requires',
  });
  Object.defineProperty(item, 'fromKind', {
    enumerable: true,
    value: 'agreement',
  });
  Object.defineProperty(item, 'toKind', { enumerable: true, value: 'payment' });
  Object.defineProperty(item, 'from', { enumerable: true, value: 'agreement' });
  Object.defineProperty(item, 'to', { enumerable: true, value: 'pay-fee' });
  Object.defineProperty(item, 'requirements', {
    enumerable: true,
    get() {
      reqReads += 1;
      return reqReads === 1 ? ['payment-duty'] : [123];
    },
  });

  const items = [];
  Object.defineProperty(items, 0, {
    enumerable: true,
    get() {
      itemReads += 1;
      return itemReads === 1 ? item : null;
    },
  });

  const left = { human: true };
  Object.defineProperty(left, 'items', {
    enumerable: true,
    get() {
      itemsReads += 1;
      return itemsReads === 1 ? items : [];
    },
  });
  Object.defineProperty(left, 'documentId', {
    enumerable: true,
    get() {
      docReads += 1;
      return docReads === 1 ? 'doc-1' : 'doc-2';
    },
  });
  Object.defineProperty(left, 'role', {
    enumerable: true,
    get() {
      roleReads += 1;
      return roleReads === 1 ? 'human' : 'model-assistant';
    },
  });
  Object.defineProperty(left, 'reviewerId', {
    enumerable: true,
    get() {
      reviewerReads += 1;
      return reviewerReads === 1 ? 'gpt-4o' : 'alice';
    },
  });

  const right = {
    documentId: 'doc-1',
    human: true,
    role: 'human',
    reviewerId: 'bob',
    items: [
      {
        evidenceId: 'ev-1',
        relation: 'requires',
        fromKind: 'agreement',
        toKind: 'payment',
        from: 'agreement',
        to: 'pay-fee',
        requirements: ['payment-duty'],
      },
    ],
  };

  const report = comparePasses(left, right);
  assert.equal(itemsReads, 1);
  assert.equal(itemReads, 1);
  assert.equal(reqReads, 1);
  assert.equal(evidenceReads, 1);
  assert.equal(docReads, 1);
  assert.equal(roleReads, 1);
  assert.equal(reviewerReads, 1);

  assert.equal(report.documents, 1);
  assert.equal(report.humanA, false);
  assert.equal(report.humanB, true);
  assert.equal(report.evidence.agreement, 1);
  assert.equal(report.binding.agreement, 1);
  assert.equal(report.gates.stable, true);
});

test('comparePasses rejects mid-loop array mutation, -0 Proxy lengths, and sparse prototype holes', () => {
  const growingItems = [
    {
      evidenceId: 'ev-1',
      relation: 'requires',
      fromKind: 'agreement',
      toKind: 'payment',
      requirements: ['payment-duty'],
    },
  ];
  const baseItem = growingItems[0];
  Object.defineProperty(growingItems, 0, {
    enumerable: true,
    get() {
      growingItems.push({ ...baseItem, evidenceId: 'ev-2' });
      return baseItem;
    },
  });
  assert.throws(
    () => comparePasses({ items: growingItems }, { items: [] }),
    /Each annotation item must be a JSON object/
  );

  const growingReqs = ['payment-duty'];
  Object.defineProperty(growingReqs, 0, {
    enumerable: true,
    get() {
      growingReqs.push('extra');
      return 'payment-duty';
    },
  });
  assert.throws(
    () =>
      comparePasses(
        { items: [{ ...baseItem, requirements: growingReqs }] },
        { items: [] }
      ),
    /Each annotation item must be a JSON object/
  );

  const negZeroItems = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => comparePasses({ items: negZeroItems }, { items: [] }),
    /Annotation pass must include an items array/
  );

  const negZeroReqs = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      comparePasses(
        { items: [{ ...baseItem, requirements: negZeroReqs }] },
        { items: [] }
      ),
    /Each annotation item must be a JSON object/
  );

  const sparseWithProto = new Array(1);
  Object.setPrototypeOf(
    sparseWithProto,
    Object.assign(Object.create(Array.prototype), { 0: baseItem })
  );
  assert.throws(
    () => comparePasses({ items: sparseWithProto }, { items: [] }),
    /Each annotation item must be a JSON object/
  );
});

test('comparePasses ignores custom Symbol.iterator on requirements and rejects non-primitive item fields', () => {
  const spoofedReqs = ['payment-duty'];
  spoofedReqs[Symbol.iterator] = function* () {
    yield 'spoofed-duty';
  };

  const report = comparePasses(
    {
      items: [
        {
          evidenceId: 'ev-1',
          relation: 'requires',
          fromKind: 'agreement',
          toKind: 'payment',
          requirements: spoofedReqs,
        },
      ],
    },
    {
      items: [
        {
          evidenceId: 'ev-1',
          relation: 'requires',
          fromKind: 'agreement',
          toKind: 'payment',
          requirements: ['payment-duty'],
        },
      ],
    }
  );
  assert.equal(report.requirements.agreement, 1);

  assert.throws(
    () =>
      comparePasses(
        {
          items: [
            {
              evidenceId: Object.create(null),
              relation: 'requires',
              fromKind: 'agreement',
              toKind: 'payment',
            },
          ],
        },
        { items: [] }
      ),
    /Annotation item fields must be primitive values/
  );
});
