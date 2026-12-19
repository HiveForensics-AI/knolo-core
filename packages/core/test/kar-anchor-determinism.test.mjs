import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anchorRoot,
  memberIdAnchors,
  resolveAnchor,
} from '../dist/experimental/kar/anchor.js';
import { KarError } from '../dist/experimental/kar/types.js';

test('resolveAnchor produces deterministic order-independent anchorRoot when queryTerm is omitted vs empty string', () => {
  const nodeIds = new Set(['n1']);
  const first = resolveAnchor('q', nodeIds, {
    mode: 'supplied',
    witness: [{ nodeId: 'n1' }, { nodeId: 'n1', queryTerm: '' }],
  });
  const second = resolveAnchor('q', nodeIds, {
    mode: 'supplied',
    witness: [{ nodeId: 'n1', queryTerm: '' }, { nodeId: 'n1' }],
  });
  assert.deepEqual(first.commitment, second.commitment);
  assert.equal(anchorRoot(first.commitment), anchorRoot(second.commitment));
});

test('resolveAnchor, memberIdAnchors, and anchorRoot enforce own fields and reject malformed nodeIds or sparse inputs', () => {
  const nodeIds = new Set(['n1']);
  const baseline = resolveAnchor('q', nodeIds, {
    mode: 'supplied',
    witness: [{ nodeId: 'n1' }],
  });

  Object.defineProperty(Object.prototype, 'queryTerm', {
    value: 'injected-term',
    configurable: true,
    writable: true,
  });
  try {
    const res = resolveAnchor('q', nodeIds, {
      mode: 'supplied',
      witness: [{ nodeId: 'n1' }],
    });
    assert.deepEqual(res.commitment, baseline.commitment);
    assert.equal(anchorRoot(res.commitment), anchorRoot(baseline.commitment));
  } finally {
    delete Object.prototype.queryTerm;
  }

  // eslint-disable-next-line no-sparse-arrays
  const sparseWitness = [{ nodeId: 'n1' }, , { nodeId: 'n1' }];
  assert.throws(
    () =>
      resolveAnchor('q', nodeIds, { mode: 'supplied', witness: sparseWitness }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => resolveAnchor('q', nodeIds, null),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => resolveAnchor('q', nodeIds, { mode: 'unknown' }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => memberIdAnchors(null, nodeIds),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => memberIdAnchors('n1', null),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () =>
      resolveAnchor('q', {}, { mode: 'supplied', witness: [{ nodeId: 'n1' }] }),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => anchorRoot(null),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
  assert.throws(
    () => anchorRoot(Object.create(baseline.commitment)),
    (err) => err instanceof KarError && err.code === 'KAR_PLAN_INVALID'
  );
});
