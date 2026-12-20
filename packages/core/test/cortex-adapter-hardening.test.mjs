import assert from 'node:assert/strict';
import test from 'node:test';
import {
  automaticSelection,
  citationsFor,
  rankHits,
  statusForHits,
  toEvidence,
  validateSelection,
  validateSubquestions,
  validateSynthesis,
} from '../dist/cortex/adapter.js';
import { CortexError } from '../dist/cortex/errors.js';
import { CORTEX_DEFAULT_POLICY } from '../dist/cortex/policy.js';

function makeHit(id, score = 1, excerpt = 'excerpt') {
  return {
    id,
    score,
    excerpt,
    sourceDigest: 'sha256-' + 'a'.repeat(64),
  };
}

function makeEvidence(id, excerpt = 'excerpt') {
  return {
    id,
    score: 1,
    excerpt,
    sourceDigest: 'sha256-' + 'a'.repeat(64),
  };
}

test('cortex adapter rejects revoked Proxies with CortexError instead of raw TypeError', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({}, {});
  revokeObj();
  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([], {});
  revokeArr();

  const hits = [makeHit('h1', 1)];
  const ev = [makeEvidence('h1')];

  assert.throws(
    () => validateSubquestions(revokedObj, CORTEX_DEFAULT_POLICY),
    CortexError
  );
  assert.throws(
    () =>
      validateSubquestions({ subquestions: revokedArr }, CORTEX_DEFAULT_POLICY),
    CortexError
  );
  assert.throws(
    () => validateSubquestions({ subquestions: ['q'] }, revokedObj),
    CortexError
  );

  assert.throws(
    () => validateSelection(revokedObj, hits, CORTEX_DEFAULT_POLICY),
    CortexError
  );
  assert.throws(
    () =>
      validateSelection(
        { selectedIds: revokedArr, reason: 'ok' },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSelection(
        { selectedIds: ['h1'], reason: 'ok', rejected: revokedArr },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSelection(
        { selectedIds: ['h1'], reason: 'ok' },
        revokedArr,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );

  assert.throws(
    () => validateSynthesis(revokedObj, ev, CORTEX_DEFAULT_POLICY),
    CortexError
  );
  assert.throws(
    () =>
      validateSynthesis(
        { text: 'ok', claims: revokedArr },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(() => rankHits(revokedArr), CortexError);
  assert.throws(() => toEvidence(revokedArr), CortexError);
  assert.throws(() => citationsFor(revokedArr), CortexError);
});

test('cortex adapter rejects inherited prototype properties and sparse arrays', () => {
  const hits = [makeHit('h1', 1)];
  const ev = [makeEvidence('h1')];

  const inheritedSub = Object.create({ subquestions: ['valid question'] });
  assert.throws(
    () => validateSubquestions(inheritedSub, CORTEX_DEFAULT_POLICY),
    CortexError
  );

  const inheritedSel = Object.create({ selectedIds: ['h1'], reason: 'ok' });
  assert.throws(
    () => validateSelection(inheritedSel, hits, CORTEX_DEFAULT_POLICY),
    CortexError
  );

  const inheritedSyn = Object.create({
    text: 'ok',
    citations: [{ evidenceId: 'h1' }],
  });
  assert.throws(
    () => validateSynthesis(inheritedSyn, ev, CORTEX_DEFAULT_POLICY),
    CortexError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseSub = [, 'valid question'];
  assert.throws(
    () =>
      validateSubquestions({ subquestions: sparseSub }, CORTEX_DEFAULT_POLICY),
    CortexError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseIds = [, 'h1'];
  assert.throws(
    () =>
      validateSelection(
        { selectedIds: sparseIds, reason: 'ok' },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );

  assert.throws(
    () =>
      validateSynthesis(
        {
          text: 'answer',
          claims: [{ text: 'c1', evidenceIds: sparseIds }],
          citations: [{ evidenceId: 'h1' }],
        },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseHits = [, makeHit('h1', 1)];
  assert.throws(() => rankHits(sparseHits), CortexError);
});

test('cortex adapter handles Symbol ids, non-array optional fields, and invalid policy/Proxy lengths with CortexError', () => {
  const hits = [makeHit('h1', 1)];
  const ev = [makeEvidence('h1')];

  assert.throws(
    () =>
      validateSelection(
        { selectedIds: [Symbol('bad')], reason: 'ok' },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSynthesis(
        {
          text: 'answer',
          claims: [{ text: 'c1', evidenceIds: [Symbol('bad')] }],
          citations: [{ evidenceId: 'h1' }],
        },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );

  // Non-array optional list fields must throw CortexError (not iterate string chars or raw TypeError)
  assert.throws(
    () =>
      validateSelection(
        { selectedIds: ['h1'], reason: 'ok', rejected: 'abc' },
        hits,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSynthesis(
        { text: 'ok', claims: 'abc', citations: [{ evidenceId: 'h1' }] },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSynthesis(
        { text: 'ok', citations: 'abc' },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSynthesis(
        { text: 'ok', citations: [{ evidenceId: 'h1' }], gaps: 42 },
        ev,
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );

  // Invalid policy bounds
  for (const bad of [NaN, Infinity, -1, 0, 1.5, '2']) {
    assert.throws(
      () =>
        validateSubquestions(
          { subquestions: ['q1'] },
          { ...CORTEX_DEFAULT_POLICY, maxRounds: bad }
        ),
      CortexError
    );
    assert.throws(
      () =>
        validateSelection({ selectedIds: ['h1'], reason: 'ok' }, hits, {
          ...CORTEX_DEFAULT_POLICY,
          maxEvidenceInAnswer: bad,
        }),
      CortexError
    );
    assert.throws(
      () =>
        automaticSelection(hits, {
          ...CORTEX_DEFAULT_POLICY,
          maxEvidenceInAnswer: bad,
        }),
      CortexError
    );
  }

  // Proxy with negative or huge length must fail cleanly without OOM
  const negLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateSubquestions(
        { subquestions: negLenProxy },
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(
    () =>
      validateSubquestions(
        { subquestions: hugeLenProxy },
        CORTEX_DEFAULT_POLICY
      ),
    CortexError
  );
  assert.throws(() => rankHits(negLenProxy), CortexError);
  assert.throws(() => rankHits(hugeLenProxy), CortexError);
});

test('rankHits sorts extreme finite scores without overflow, rejects non-finite scores, and reads getters once', () => {
  const ranked = rankHits([
    makeHit('neg', -1e308),
    makeHit('pos', 1e308),
    makeHit('zero', 0),
    makeHit('tie-b', 1e308),
  ]);
  assert.deepEqual(
    ranked.map((h) => h.id),
    ['pos', 'tie-b', 'zero', 'neg']
  );

  assert.throws(
    () => rankHits([makeHit('nan', NaN), makeHit('ok', 1)]),
    CortexError
  );
  assert.throws(() => rankHits([makeHit('inf', Infinity)]), CortexError);

  let scoreReads = 0;
  const singlePassHit = {
    id: 'h1',
    get score() {
      scoreReads += 1;
      return 1;
    },
    excerpt: 'ok',
    sourceDigest: 'sha256-' + 'a'.repeat(64),
  };
  const out = rankHits([singlePassHit, makeHit('h2', 0.5)]);
  assert.equal(out[0].id, 'h1');
  assert.equal(scoreReads, 1);

  assert.equal(statusForHits(0), 'INSUFFICIENT_EVIDENCE');
  assert.equal(statusForHits(3), 'ANSWERED');
  assert.throws(() => statusForHits(NaN), CortexError);
  assert.throws(() => statusForHits(-1), CortexError);
  assert.throws(() => statusForHits(-0), CortexError);
  assert.equal(statusForHits(0), statusForHits(+0));
  assert.throws(() => statusForHits(Infinity), CortexError);
});

test('automaticSelection reads hit.id in a single pass without re-reading mutating or throwing getters', () => {
  let idReadsA = 0;
  const singlePassHitA = {
    get id() {
      idReadsA += 1;
      if (idReadsA > 1) {
        throw new Error('second read of id must not happen');
      }
      return 'h-top';
    },
    score: 10,
    excerpt: 'top',
    sourceDigest: 'sha256-' + 'a'.repeat(64),
  };

  let idReadsB = 0;
  const mutatingHitB = {
    get id() {
      idReadsB += 1;
      return idReadsB === 1 ? 'h-second' : 'h-mutated';
    },
    score: 5,
    excerpt: 'second',
    sourceDigest: 'sha256-' + 'b'.repeat(64),
  };

  const result = automaticSelection([mutatingHitB, singlePassHitA], {
    ...CORTEX_DEFAULT_POLICY,
    maxEvidenceInAnswer: 1,
  });

  assert.equal(idReadsA, 1);
  assert.equal(idReadsB, 1);
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0], singlePassHitA);
  assert.deepEqual(result.rejected, [{ id: 'h-second', reason: 'over-cap' }]);
});

test('validateSynthesis rejects invalid policy.requireCitations and statusForHits rejects non-safe integers', () => {
  const evidence = [makeEvidence('e1', 'fact')];
  const validOutput = {
    text: 'Answer',
    claims: [{ text: 'Claim', evidenceIds: ['e1'] }],
    citations: [{ evidenceId: 'e1', excerpt: 'fact' }],
    gaps: [],
  };

  assert.doesNotThrow(() =>
    validateSynthesis(validOutput, evidence, CORTEX_DEFAULT_POLICY)
  );

  assert.throws(
    () =>
      validateSynthesis(validOutput, evidence, {
        ...CORTEX_DEFAULT_POLICY,
        requireCitations: 'yes',
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () =>
      validateSynthesis(validOutput, evidence, {
        ...CORTEX_DEFAULT_POLICY,
        requireCitations: 1,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () =>
      validateSynthesis(validOutput, evidence, {
        ...CORTEX_DEFAULT_POLICY,
        get requireCitations() {
          throw new Error('boom');
        },
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  assert.throws(() => statusForHits(1.5), CortexError);
  assert.throws(() => statusForHits(Number.MAX_SAFE_INTEGER + 1), CortexError);
});
