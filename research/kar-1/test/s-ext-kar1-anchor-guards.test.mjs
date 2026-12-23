import assert from 'node:assert/strict';
import test from 'node:test';
import { memberIdAnchors, resolveAnchor } from '../dist/anchor.js';

test('memberIdAnchors fails closed on non-string queries or non-Set nodeIds', () => {
  const nodes = new Set(['node_1', 'node_2']);
  assert.deepEqual(memberIdAnchors('check node_2 and node_1', nodes), ['node_1', 'node_2']);
  assert.deepEqual(memberIdAnchors(null, nodes), []);
  assert.deepEqual(memberIdAnchors('node_1', ['node_1']), []);
});

test('resolveAnchor rejects unknown modes, sparse witnesses, inherited fields, and exotic anchor objects', () => {
  const nodes = new Set(['n1']);

  assert.equal(resolveAnchor('n1', nodes, null).rejected, true);
  assert.equal(resolveAnchor('n1', nodes, { mode: 'unknown' }).rejected, true);
  assert.equal(
    resolveAnchor('n1', nodes, { mode: 'recompute', procedure: 123 }).rejected,
    true
  );

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { mode: 'supplied', witness: [{ nodeId: 'n1' }] }
  );
  assert.equal(resolveAnchor('n1', nodes, strippedErr).rejected, true);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[0] = { nodeId: 'n1' };
  const sparseWitness = Object.setPrototypeOf([, ], sparseProto);
  assert.equal(
    resolveAnchor('n1', nodes, { mode: 'supplied', witness: sparseWitness }).rejected,
    true
  );

  const inheritedWitnessRecord = Object.create({ nodeId: 'n1' });
  assert.equal(
    resolveAnchor('n1', nodes, { mode: 'supplied', witness: [inheritedWitnessRecord] }).rejected,
    true
  );

  assert.equal(
    resolveAnchor('n1', nodes, { mode: 'supplied', witness: [{ nodeId: 'n1', queryTerm: 42 }] }).rejected,
    true
  );

  const valid = resolveAnchor('n1', nodes, { mode: 'supplied', witness: [{ nodeId: 'n1', queryTerm: 'q' }] });
  assert.equal(valid.rejected, false);
  assert.deepEqual(valid.commitment.nodes, ['n1']);
});
