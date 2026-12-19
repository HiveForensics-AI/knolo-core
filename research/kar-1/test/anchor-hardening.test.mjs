import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorRoot, memberIdAnchors, resolveAnchor } from '../dist/anchor.js';

test('resolveAnchor rejects malformed, unknown-mode, and hostile proxy anchor specs without throwing', () => {
  const nodeIds = new Set(['n1', 'n2']);
  const revokedAnchor = Proxy.revocable(
    { mode: 'recompute', procedure: 'member-id-v1' },
    {}
  );
  revokedAnchor.revoke();

  const revokedSet = Proxy.revocable(new Set(['n1']), {});
  revokedSet.revoke();

  for (const badAnchor of [
    null,
    undefined,
    'recompute',
    [],
    {},
    { mode: 'unknown-mode' },
    { mode: 'recompute', procedure: '' },
    { mode: 'recompute', procedure: 42 },
    { mode: 'supplied', witness: null },
    { mode: 'supplied', witness: 'not-an-array' },
    revokedAnchor.proxy,
  ]) {
    const res = resolveAnchor('n1', nodeIds, badAnchor);
    assert.equal(res.rejected, true);
    assert.deepEqual(res.commitment, {
      mode: null,
      procedure: null,
      witness: null,
      nodes: [],
    });
  }

  // Hostile / revoked nodeIds set and non-string query reject cleanly
  const badQueryRes = resolveAnchor(null, nodeIds, {
    mode: 'recompute',
    procedure: 'member-id-v1',
  });
  assert.equal(badQueryRes.rejected, true);

  const badSetRes = resolveAnchor('n1', revokedSet.proxy, {
    mode: 'recompute',
    procedure: 'member-id-v1',
  });
  assert.equal(badSetRes.rejected, true);

  // memberIdAnchors handles non-string query and revoked Set without crashing
  assert.deepEqual(memberIdAnchors(null, nodeIds), []);
  assert.deepEqual(memberIdAnchors('n1 n2', revokedSet.proxy), []);
});

test('resolveAnchor ignores inherited prototype properties and rejects sparse or malformed witness entries', () => {
  const nodeIds = new Set(['n1', 'n2']);

  // Inherited mode/procedure/witness must not be honored
  const inheritedAnchor = Object.create({
    mode: 'recompute',
    procedure: 'member-id-v1',
  });
  assert.equal(resolveAnchor('n1', nodeIds, inheritedAnchor).rejected, true);

  // Inherited queryTerm on witness record must not leak into commitment
  const protoRecord = Object.create({ queryTerm: 'leaked-term' });
  protoRecord.nodeId = 'n1';
  const res = resolveAnchor('n1', nodeIds, {
    mode: 'supplied',
    witness: [protoRecord],
  });
  assert.equal(res.rejected, false);
  assert.deepEqual(res.commitment.witness, [{ nodeId: 'n1' }]);
  assert.equal('queryTerm' in res.commitment.witness[0], false);

  // Object.create(null) anchor and witness record work cleanly
  const nullProtoRecord = Object.create(null);
  nullProtoRecord.nodeId = 'n2';
  nullProtoRecord.queryTerm = 'q';
  const nullProtoAnchor = Object.create(null);
  nullProtoAnchor.mode = 'supplied';
  nullProtoAnchor.witness = [nullProtoRecord];
  const nullProtoRes = resolveAnchor('q', nodeIds, nullProtoAnchor);
  assert.equal(nullProtoRes.rejected, false);
  assert.deepEqual(nullProtoRes.commitment.witness, [
    { nodeId: 'n2', queryTerm: 'q' },
  ]);

  // Sparse witness array, revoked witness record, and invalid field types reject cleanly
  const sparse = [];
  sparse[1] = { nodeId: 'n1' };
  assert.equal(
    resolveAnchor('q', nodeIds, { mode: 'supplied', witness: sparse }).rejected,
    true
  );

  const revokedRec = Proxy.revocable({ nodeId: 'n1' }, {});
  revokedRec.revoke();
  assert.equal(
    resolveAnchor('q', nodeIds, {
      mode: 'supplied',
      witness: [revokedRec.proxy],
    }).rejected,
    true
  );
  assert.equal(
    resolveAnchor('q', nodeIds, { mode: 'supplied', witness: [{ nodeId: '' }] })
      .rejected,
    true
  );
  assert.equal(
    resolveAnchor('q', nodeIds, {
      mode: 'supplied',
      witness: [{ nodeId: 'n1', queryTerm: 123 }],
    }).rejected,
    true
  );
});

test('resolveAnchor sorts undefined vs empty queryTerm deterministically, preserves Proxy get traps, and anchorRoot validates commitment', () => {
  const nodeIds = new Set(['n1']);

  const orderA = resolveAnchor('q', nodeIds, {
    mode: 'supplied',
    witness: [{ nodeId: 'n1', queryTerm: '' }, { nodeId: 'n1' }],
  });
  const orderB = resolveAnchor('q', nodeIds, {
    mode: 'supplied',
    witness: [{ nodeId: 'n1' }, { nodeId: 'n1', queryTerm: '' }],
  });
  assert.equal(orderA.rejected, false);
  assert.deepEqual(orderA.commitment.witness, orderB.commitment.witness);
  assert.equal(anchorRoot(orderA.commitment), anchorRoot(orderB.commitment));

  // Proxy with get trap is respected
  let trapHits = 0;
  const proxiedAnchor = new Proxy(
    { mode: 'supplied', witness: [{ nodeId: 'n1', queryTerm: 'x' }] },
    {
      get(target, prop, receiver) {
        trapHits += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const proxiedRes = resolveAnchor('x', nodeIds, proxiedAnchor);
  assert.equal(proxiedRes.rejected, false);
  assert.equal(trapHits > 0, true);
  assert.deepEqual(proxiedRes.commitment.nodes, ['n1']);

  // anchorRoot rejects malformed or revoked Proxy commitments
  const revokedCommitment = Proxy.revocable(orderA.commitment, {});
  revokedCommitment.revoke();
  assert.throws(() => anchorRoot(null), TypeError);
  assert.throws(
    () =>
      anchorRoot({ mode: 'bogus', procedure: null, witness: null, nodes: [] }),
    TypeError
  );
  assert.throws(() => anchorRoot(revokedCommitment.proxy), TypeError);
});
