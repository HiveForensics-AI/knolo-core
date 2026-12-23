import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePasses } from '../bin/kar-benchmark.mjs';

test('comparePasses snapshots each item field once across all metrics and rejects Symbol fields', () => {
  let relationReads = 0;
  let reqReads = 0;
  const left = {
    documentId: 'doc-1',
    human: true,
    role: 'human',
    reviewerId: 'alice',
    items: [
      {
        evidenceId: 'ev-1',
        get relation() {
          relationReads += 1;
          return relationReads === 1 ? 'supports' : 'opposes';
        },
        from: 'a',
        to: 'b',
        fromKind: 'right',
        toKind: 'obligation',
        get requirements() {
          reqReads += 1;
          return reqReads === 1 ? ['stated-support'] : ['tampered'];
        },
      },
    ],
  };
  const right = {
    documentId: 'doc-1',
    human: true,
    role: 'human',
    reviewerId: 'bob',
    items: [
      {
        evidenceId: 'ev-1',
        relation: 'supports',
        from: 'a',
        to: 'b',
        fromKind: 'right',
        toKind: 'obligation',
        requirements: ['stated-support'],
      },
    ],
  };

  const report = comparePasses(left, right);
  assert.equal(relationReads, 1);
  assert.equal(reqReads, 1);
  assert.equal(report.relation.agreement, 1);
  assert.equal(report.binding.agreement, 1);
  assert.equal(report.gates.stable, true);

  assert.throws(
    () =>
      comparePasses(
        {
          documentId: 'doc-1',
          items: [{ evidenceId: Symbol('x'), relation: 'supports' }],
        },
        right
      ),
    /must be a JSON primitive/
  );
});

test('comparePasses rejects mid-traversal mutation of items array', () => {
  const arr = [
    {
      evidenceId: 'ev-1',
      relation: 'supports',
      from: 'a',
      to: 'b',
      fromKind: 'right',
      toKind: 'obligation',
      requirements: ['stated-support'],
    },
  ];
  const mutating = new Proxy(arr, {
    get(target, prop, receiver) {
      if (prop === '0') {
        target.push({ evidenceId: 'ev-2', relation: 'requires' });
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => comparePasses({ documentId: 'doc-1', items: mutating }, { documentId: 'doc-1', items: [] }),
    /must not mutate/
  );

  // Revoked Proxy in pass, pass.items, item, or item.requirements fails closed cleanly.
  const { proxy: revokedPass, revoke: revokePass } = Proxy.revocable(
    { documentId: 'doc-1', items: [] },
    {}
  );
  revokePass();
  assert.throws(
    () => comparePasses(revokedPass, { documentId: 'doc-1', items: [] }),
    (err) => err instanceof Error && !(err instanceof TypeError) && /Annotation passes must be objects/.test(err.message)
  );

  const { proxy: revokedItems, revoke: revokeItems } = Proxy.revocable([], {});
  revokeItems();
  assert.throws(
    () => comparePasses({ documentId: 'doc-1', items: revokedItems }, { documentId: 'doc-1', items: [] }),
    (err) => err instanceof Error && !(err instanceof TypeError) && /items array/.test(err.message)
  );

  const { proxy: revokedReqs, revoke: revokeReqs } = Proxy.revocable(['stated-support'], {});
  revokeReqs();
  assert.throws(
    () =>
      comparePasses(
        {
          documentId: 'doc-1',
          items: [{ evidenceId: 'ev-1', requirements: revokedReqs }],
        },
        { documentId: 'doc-1', items: [] }
      ),
    (err) => err instanceof Error && !(err instanceof TypeError) && /string requirements/.test(err.message)
  );
});
