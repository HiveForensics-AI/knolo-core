import assert from 'node:assert/strict';
import test from 'node:test';
import { explainKarResult } from '../explain.mjs';

test('explainKarResult rejects null, exotic, and inherited envelopes/contexts and guards malformed arrays', () => {
  assert.throws(() => explainKarResult(null, {}), TypeError);
  assert.throws(() => explainKarResult({ status: 'SATISFIED' }, null), TypeError);

  const strippedErr = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    { status: 'SATISFIED' }
  );
  assert.throws(() => explainKarResult(strippedErr, {}), TypeError);

  const inheritedKar = Object.create({ status: 'SATISFIED' });
  assert.throws(() => explainKarResult(inheritedKar, {}), TypeError);

  const inheritedCoverage = Object.create({ F_S: { required: 1, covered: 0 } });
  const explained = explainKarResult(
    {
      status: 'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      evidenceIds: ['e1', 42],
      choices: [null, { evidenceId: 'e1', frontiers: ['F_S'] }],
      witnesses: [null, { frontier: 'F_S', evidenceId: 'e1', path: [null, { relation: 'r1' }] }],
      decision: { coverage: inheritedCoverage },
      frontiers: Object.create({ F_S: ['leaked'] }),
      roots: Object.create({ karRoot: 'sha256-leaked' }),
    },
    { plan: null, graph: { nodes: 'not-array' }, query: 'q' }
  );
  assert.equal(explained.status, 'UNSATISFIED_EVIDENCE_REQUIREMENTS');
  assert.deepEqual(explained.abstention.unmet, []);
  assert.equal(explained.evidence.length, 1);
  assert.deepEqual(explained.evidence[0].relations, ['r1']);
  assert.equal(explained.lines.some((line) => line.includes('leaked')), false);

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), { status: 'SATISFIED' }),
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), { status: 'SATISFIED' }),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), { status: 'SATISFIED' }),
    Object.assign(Object.setPrototypeOf(rejected, null), { status: 'SATISFIED' }),
  ];
  for (const exotic of strippedExotics) {
    assert.throws(
      () => explainKarResult(exotic, {}),
      /explainKarResult requires a plain envelope or KarResult object/
    );
    assert.throws(
      () => explainKarResult({ status: 'SATISFIED' }, exotic),
      /explainKarResult requires a plain context object/
    );
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => explainKarResult(revoked.proxy, {}),
    /explainKarResult requires a plain envelope or KarResult object/
  );
  assert.throws(
    () => explainKarResult({ status: 'SATISFIED' }, revoked.proxy),
    /explainKarResult requires a plain context object/
  );
  const withRevokedArrays = explainKarResult(
    {
      status: 'SATISFIED',
      evidenceIds: revoked.proxy,
      choices: revoked.proxy,
      witnesses: revoked.proxy,
      frontiers: { F_S: revoked.proxy },
    },
    { plan: null, graph: { nodes: revoked.proxy }, query: 'q' }
  );
  assert.equal(withRevokedArrays.status, 'SATISFIED');
  assert.deepEqual(withRevokedArrays.evidence, []);
});
