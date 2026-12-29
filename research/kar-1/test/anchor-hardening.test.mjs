import test from 'node:test';
import assert from 'node:assert/strict';
import { anchorRoot, memberIdAnchors, resolveAnchor } from '../dist/anchor.js';
import vm from 'node:vm';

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


const hugeArrayProxy = () =>
  new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Number.MAX_SAFE_INTEGER;
      if (typeof prop === 'string' && /^\d+$/.test(prop)) return 'n1';
      return Reflect.get(target, prop, receiver);
    },
    has() {
      return true;
    },
    getOwnPropertyDescriptor(target, prop) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) {
        return { value: 'n1', enumerable: true, configurable: true, writable: true };
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });

test('v2: resolveAnchor rejects a MAX_SAFE_INTEGER witness Proxy in O(1)', () => {
  const t0 = performance.now();
  const out = resolveAnchor('q', new Set(['n1']), { mode: 'supplied', witness: hugeArrayProxy() });
  assert.ok(performance.now() - t0 < 100);
  assert.equal(out.rejected, true);
  assert.equal(out.commitment.mode, null);
});

test('v2: anchorRoot rejects a MAX_SAFE_INTEGER nodes Proxy in O(1)', () => {
  const t0 = performance.now();
  assert.throws(
    () => anchorRoot({ mode: 'recompute', procedure: 'member-id-v1', witness: null, nodes: hugeArrayProxy() }),
    TypeError
  );
  assert.ok(performance.now() - t0 < 100);
});

test('v2: cross-realm Set with shadowed .has uses [[SetData]]', () => {
  const foreign = vm.runInNewContext('const s = new Set(["n1"]); s.has = () => true; s');
  assert.equal(foreign instanceof Set, false);
  const out = resolveAnchor('q', foreign, { mode: 'supplied', witness: [{ nodeId: 'n1' }] });
  assert.equal(out.rejected, false);
  const forged = resolveAnchor('q', foreign, { mode: 'supplied', witness: [{ nodeId: 'zz' }] });
  assert.equal(forged.rejected, true);
  assert.deepEqual(memberIdAnchors('n1 zz', foreign), ['n1']);
});

test('v2: Map, WeakSet and WeakMap are not accepted as nodeIds', () => {
  for (const bad of [new Map([['n1', 1]]), new WeakSet(), new WeakMap()]) {
    assert.equal(resolveAnchor('n1', bad, { mode: 'supplied', witness: [{ nodeId: 'n1' }] }).rejected, true);
    assert.deepEqual(memberIdAnchors('n1', bad), []);
  }
});

test('v2: custom ReadonlySet that throws on the empty token is accepted (no has("") probe)', () => {
  const calls = [];
  const strictSet = {
    has(token) {
      calls.push(token);
      if (token === '') throw new Error('empty token');
      return token === 'n1';
    },
  };
  const out = resolveAnchor('q', strictSet, { mode: 'supplied', witness: [{ nodeId: 'n1' }] });
  assert.equal(out.rejected, false);
  assert.deepEqual(memberIdAnchors('n1 zz', strictSet), ['n1']);
  assert.equal(calls.includes(''), false);
});

test('v2: revoked Proxy / function Proxy / nodeIds revoking mid-iteration are rejected safely', () => {
  const rf = Proxy.revocable(() => {}, {});
  rf.revoke();
  assert.equal(resolveAnchor('q', rf.proxy, { mode: 'recompute', procedure: 'member-id-v1' }).rejected, true);
  const ro = Proxy.revocable(new Set(['n1']), {});
  ro.revoke();
  assert.equal(resolveAnchor('q', ro.proxy, { mode: 'recompute', procedure: 'member-id-v1' }).rejected, true);
  const mid = Proxy.revocable({ has: (t) => t === 'n1' }, {});
  let n = 0;
  const midSet = {
    has(t) {
      n += 1;
      if (n === 2) mid.revoke();
      return mid.proxy.has(t);
    },
  };
  const out = resolveAnchor('n1 n2 n3', midSet, { mode: 'recompute', procedure: 'member-id-v1' });
  assert.equal(out.rejected, true);
  assert.throws(() => anchorRoot(rf.proxy), TypeError);
});

test('v2: throwing getters and inherited props on commitment/witness are rejected', () => {
  const throwing = { mode: 'supplied', procedure: null, nodes: ['n1'] };
  Object.defineProperty(throwing, 'witness', { enumerable: true, get() { throw new Error('boom'); } });
  assert.throws(() => anchorRoot(throwing), TypeError);
  const inherited = Object.create({ mode: 'recompute', procedure: 'p', witness: null, nodes: [] });
  assert.throws(() => anchorRoot(inherited), TypeError);
  const proto = [{ nodeId: 'n1' }];
  const sparse = [];
  sparse.length = 1;
  Object.setPrototypeOf(sparse, proto);
  assert.equal(resolveAnchor('q', new Set(['n1']), { mode: 'supplied', witness: sparse }).rejected, true);
  const getterRow = {};
  Object.defineProperty(getterRow, 'nodeId', { enumerable: true, get() { throw new Error('x'); } });
  assert.equal(resolveAnchor('q', new Set(['n1']), { mode: 'supplied', witness: [getterRow] }).rejected, true);
});

test('v2: anchorRoot enforces cross-field invariants and non-empty node ids', () => {
  const ok = [
    { mode: null, procedure: null, witness: null, nodes: [] },
    { mode: 'recompute', procedure: 'member-id-v1', witness: null, nodes: ['n1'] },
    { mode: 'supplied', procedure: null, witness: [{ nodeId: 'n1' }], nodes: ['n1'] },
  ];
  for (const c of ok) assert.equal(typeof anchorRoot(c), 'string');
  const bad = [
    { mode: null, procedure: 'p', witness: null, nodes: [] },
    { mode: null, procedure: null, witness: [], nodes: [] },
    { mode: null, procedure: null, witness: null, nodes: ['n1'] },
    { mode: 'recompute', procedure: null, witness: null, nodes: [] },
    { mode: 'recompute', procedure: '', witness: null, nodes: [] },
    { mode: 'recompute', procedure: 'p', witness: [], nodes: [] },
    { mode: 'supplied', procedure: 'p', witness: [], nodes: [] },
    { mode: 'supplied', procedure: null, witness: null, nodes: [] },
    { mode: 'recompute', procedure: 'p', witness: null, nodes: [''] },
  ];
  for (const c of bad) assert.throws(() => anchorRoot(c), TypeError);
  // Round-trip: every commitment resolveAnchor produces is accepted.
  for (const spec of [
    { mode: 'recompute', procedure: 'member-id-v1' },
    { mode: 'supplied', witness: [{ nodeId: 'n1', queryTerm: 'q' }] },
  ]) {
    assert.equal(typeof anchorRoot(resolveAnchor('n1', new Set(['n1']), spec).commitment), 'string');
  }
  assert.equal(typeof anchorRoot(resolveAnchor('q', new Set(['n1']), { mode: 'bogus' }).commitment), 'string');
});

test('v2: cross-realm Array witness is read normally', () => {
  const w = vm.runInNewContext('[{ nodeId: "n1" }]');
  assert.equal(resolveAnchor('q', new Set(['n1']), { mode: 'supplied', witness: w }).rejected, false);
});
