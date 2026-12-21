import assert from 'node:assert/strict';
import test from 'node:test';
import { explainKarResult } from '../explain.mjs';
import { writeFixtures } from '../materialize.mjs';

test('explainKarResult dedups and clones satisfiedFrontiers per row (no aliased O(N^2) JSON amplification)', () => {
  const kar = {
    status: 'SATISFIED',
    choices: [{ evidenceId: 'e1', frontiers: new Array(50_000).fill('F_S') }],
    witnesses: Array.from({ length: 49_999 }, (_, i) => ({
      frontier: 'W' + i,
      evidenceId: 'e1',
      path: [],
    })),
  };
  const started = performance.now();
  const out = explainKarResult(kar, {});
  const json = JSON.stringify(out);
  const elapsed = performance.now() - started;
  assert.ok(json.length < 50_000_000);
  assert.ok(elapsed < 5_000, 'took ' + elapsed + 'ms');
  let total = 0;
  for (const row of out.evidence) {
    total += row.satisfiedFrontiers.length;
    for (const f of row.satisfiedFrontiers) assert.equal(f, 'F_S');
  }
  assert.ok(total <= 100_000);

  // Smaller variant with budget headroom: every row gets its own deduped copy.
  const small = explainKarResult(
    {
      status: 'SATISFIED',
      choices: [{ evidenceId: 'e1', frontiers: new Array(1_000).fill('F_S') }],
      witnesses: Array.from({ length: 1_000 }, (_, i) => ({
        frontier: 'W' + i,
        evidenceId: 'e1',
        path: [],
      })),
    },
    {}
  );
  assert.equal(small.evidence.length, 1_000);
  for (const row of small.evidence)
    assert.deepEqual(row.satisfiedFrontiers, ['F_S']);
  small.evidence[0].satisfiedFrontiers.push('MUTATED');
  assert.notEqual(
    small.evidence[0].satisfiedFrontiers,
    small.evidence[1].satisfiedFrontiers
  );
  assert.deepEqual(small.evidence[1].satisfiedFrontiers, ['F_S']);
});

test('explainKarResult indexes admissions once: many witnesses stay fast, output unchanged and unaliased', () => {
  const room = writeFixtures().find(
    (row) => row.plan && row.envelope && row.built
  );
  assert.ok(room);
  const context = {
    query: room.built.spec.query,
    plan: room.plan,
    graph: room.built.graph,
  };
  const baseline = explainKarResult(room.envelope, context);
  const kar = room.envelope.kar;
  const extra = [];
  for (let i = 0; i < 20_000; i += 1) {
    const w = kar.witnesses[i % kar.witnesses.length];
    extra.push({ ...w, frontier: i % 2 ? w.frontier : 'Z' + i });
  }
  const big = { ...kar, witnesses: [...kar.witnesses, ...extra] };
  const started = performance.now();
  const out = explainKarResult(big, context);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 2_000, 'took ' + elapsed + 'ms');
  for (const row of baseline.evidence) {
    const hit = out.evidence.find(
      (r) => r.evidenceId === row.evidenceId && r.frontier === row.frontier
    );
    assert.deepEqual(hit, row);
  }
  const withReq = out.evidence.filter((r) => r.requirements.length > 0);
  if (withReq.length >= 1) {
    const before = JSON.stringify(out.evidence);
    withReq[0].requirements.push({ frontier: 'X', requirement: 'Y' });
    const others = out.evidence.filter((r) => r !== withReq[0]);
    assert.equal(
      others.some((r) => r.requirements.some((h) => h.frontier === 'X')),
      false
    );
    assert.ok(before.length > 0);
  }
});

test('explainKarResult reads context.plan.anchor exactly once (no TOCTOU between admissions and grounding)', () => {
  const room = writeFixtures().find(
    (row) =>
      row.plan &&
      row.envelope &&
      row.built &&
      row.plan.anchor &&
      row.plan.anchor.mode === 'supplied'
  );
  assert.ok(room);
  const real = room.plan.anchor;
  let reads = 0;
  const plan = { ...room.plan };
  Object.defineProperty(plan, 'anchor', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? real : { mode: 'recompute', procedure: 'evil' };
    },
  });
  const out = explainKarResult(room.envelope, {
    query: room.built.spec.query,
    plan,
    graph: room.built.graph,
  });
  assert.equal(reads, 1);
  assert.equal(out.grounding.mode, 'supplied');
  assert.ok(out.evidence.some((row) => row.applicable === true));
});


test('v5: explainKarResult rejects TypedArray and boxed String plan/graph in O(1)', () => {
  const kar = { status: 'SATISFIED', evidenceIds: [], witnesses: [] };
  const hostile = [new Uint8Array(10_000_000), new String('a'.repeat(10_000_000))];
  for (const value of hostile) {
    for (const ctx of [{ plan: value, query: 'q' }, { graph: value, query: 'q', plan: {} }]) {
      const t0 = performance.now();
      const out = explainKarResult(kar, ctx);
      assert.ok(performance.now() - t0 < 500, 'took ' + (performance.now() - t0));
      assert.equal(out.status, 'SATISFIED');
    }
  }
});

test('v5: nested plan.anchor getters are read once and grounding matches admissions', () => {
  const room = writeFixtures().find(
    (row) => row.plan && row.envelope && row.built && row.plan.anchor && row.plan.anchor.mode === 'supplied'
  );
  assert.ok(room);
  const real = room.plan.anchor;
  let reads = 0;
  const anchor = { ...real };
  Object.defineProperty(anchor, 'witness', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? real.witness : [{ nodeId: 'forged-node' }];
    },
  });
  const plan = { ...room.plan, anchor };
  const out = explainKarResult(room.envelope, { query: room.built.spec.query, plan, graph: room.built.graph });
  assert.equal(reads, 1);
  assert.equal(out.grounding.mode, 'supplied');
  assert.equal(out.grounding.witness.some((w) => w.nodeId === 'forged-node'), false);
  assert.deepEqual(out.grounding.witness.map((w) => w.nodeId), real.witness.map((w) => w.nodeId));
  assert.ok(out.evidence.some((row) => row.applicable === true));
});

test('v5: witness dedup has no NUL-delimiter collision', () => {
  const kar = {
    status: 'SATISFIED',
    witnesses: [
      { frontier: 'a\0b', evidenceId: 'c', path: [] },
      { frontier: 'a', evidenceId: 'b\0c', path: [] },
    ],
  };
  const out = explainKarResult(kar, {});
  assert.equal(out.evidence.length, 2);
});
