import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKarSession,
  evaluateKar,
  explainKarCertificate,
  validateKarResult,
  verifyKar,
} from '../dist/experimental/kar/index.js';

const example = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../examples/kar-ceg/manual'
);
const read = (name) => readFileSync(path.join(example, name));
const image = new Uint8Array(read('knowledge.knolo'));
const graph = JSON.parse(read('knowledge.kar.json'));
const plan = JSON.parse(read('plan.json'));
const proposition = read('query.txt').toString('utf8').trim();
const session = createKarSession({ image, graph });
const evaluate = (changes = {}) =>
  evaluateKar(session, { proposition, plan: { ...plan, ...changes } });
const satisfied = evaluate();

/** A copy of the satisfied certificate with one part changed. */
function changed(change) {
  const certificate = structuredClone(satisfied.certificate);
  change(certificate);
  return certificate;
}

test('every status the evaluator returns is a valid KAR result', () => {
  const bounds = (name) => ({ bounds: { ...plan.bounds, [name]: 0 } });
  const results = [
    satisfied,
    evaluate({
      requirements: { ...plan.requirements, F_T: ['not-in-the-graph'] },
      floors: { ...plan.floors, F_T: '1' },
    }),
    evaluate(bounds('maxClosureNodes')),
    evaluate(bounds('maxCoverVisits')),
    evaluate({
      anchor: { mode: 'supplied', witness: [{ nodeId: 'missing' }] },
    }),
    evaluate({ version: 2 }),
    evaluate({ profile: 'minimum-cover-redundancy-v1' }),
  ];
  assert.deepEqual(
    results.map((result) => result.status),
    [
      'SATISFIED',
      'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      'CLOSURE_BOUND_EXCEEDED',
      'SEARCH_BOUND_EXCEEDED',
      'ANCHOR_REJECTED',
      'PLAN_INVALID',
      'SATISFIED',
    ]
  );
  assert.ok(results.at(-1).certificate.decision.redundancy);
  for (const { status, certificate } of results) {
    assert.deepEqual(validateKarResult(certificate), {
      ok: true,
      value: certificate,
    });
    assert.equal(explainKarCertificate(certificate).status, status);
  }
  // Core 6.2.7 could round a redundancy fraction to integers above 2^53.
  const large = changed((certificate) => {
    certificate.decision.redundancy = {
      numerator: 2 ** 60,
      denominator: 2 ** 61,
    };
  });
  assert.equal(validateKarResult(large).ok, true);
});

test('a KAR result with a damaged part is not valid and is not explained', () => {
  const damaged = {
    'empty choice': (c) => (c.choices = [null]),
    'choice without an id': (c) => delete c.choices[0].evidenceId,
    'choice with an unknown frontier': (c) => (c.choices[0].frontiers = ['X']),
    'sparse witnesses': (c) => (c.witnesses = new Array(2)),
    'witness without a path': (c) => delete c.witnesses[0].path,
    'witness with a text path': (c) => (c.witnesses[0].path = 'a>b'),
    'witness step without a node': (c) => (c.witnesses[0].path = [{}]),
    'witness with a number as anchor': (c) => (c.witnesses[0].anchorId = 1),
    'decision without coverage': (c) => delete c.decision.coverage,
    'coverage as text': (c) => (c.decision.coverage.F_S = '1 of 1'),
    'negative coverage': (c) => (c.decision.coverage.F_S.covered = -1),
    'negative zero coverage': (c) => (c.decision.coverage.F_S.covered = -0),
    'cardinality as text': (c) => (c.decision.cardinality = '2'),
    'decision without a profile': (c) => delete c.decision.profile,
    'half a redundancy': (c) => (c.decision.redundancy = { numerator: 1 }),
    'negative zero redundancy': (c) =>
      (c.decision.redundancy = { numerator: -0, denominator: 1 }),
    'unknown field': (c) => (c.note = 'added'),
    'unknown witness field': (c) => (c.witnesses[0].score = 1),
    'Map as a decision': (c) =>
      (c.decision = Object.assign(new Map(), c.decision)),
  };
  for (const [name, change] of Object.entries(damaged)) {
    const certificate = changed(change);
    for (const input of [certificate, { ...satisfied, certificate }]) {
      const result = validateKarResult(input);
      assert.equal(result.ok, false, name);
      assert.equal(result.errors[0].code, 'KAR_RESULT_INVALID', name);
      assert.throws(
        () => explainKarCertificate(input),
        { message: /requires a KAR evaluation or certificate/ },
        name
      );
    }
    // Verification compares with a new evaluation and still rejects them all.
    const verdict = verifyKar({
      image,
      graph,
      proposition,
      plan,
      result: certificate,
    });
    assert.equal(verdict.ok, false, name);
  }
});

test('a KAR result is read once and hostile values fail closed', () => {
  let reads = 0;
  const once = changed((certificate) => {
    const { choices } = certificate;
    Object.defineProperty(certificate, 'choices', {
      enumerable: true,
      get: () => (reads++ === 0 ? choices : [null]),
    });
  });
  const result = validateKarResult(once);
  assert.equal(result.ok, true);
  assert.equal(reads, 1);
  assert.deepEqual(result.value, satisfied.certificate);
  assert.notEqual(result.value.witnesses, once.witnesses);

  const revoked = () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    return proxy;
  };
  for (const input of [
    revoked(),
    { certificate: revoked() },
    changed((certificate) => (certificate.choices = revoked())),
    changed((certificate) => (certificate.witnesses[0] = revoked())),
    changed((certificate) => (certificate.decision.coverage.F_S = revoked())),
    changed((certificate) =>
      Object.defineProperty(certificate, 'roots', {
        enumerable: true,
        get() {
          throw new Error('trap');
        },
      })
    ),
  ]) {
    assert.equal(validateKarResult(input).ok, false);
    assert.throws(() => explainKarCertificate(input), {
      message: /requires a KAR evaluation or certificate/,
    });
  }
});
