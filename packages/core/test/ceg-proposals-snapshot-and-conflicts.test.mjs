import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CEG_DECISIONS_FORMAT,
  CEG_PRODUCER_RUN_FORMAT,
} from '../dist/experimental/kar/authoring/domain.js';
import {
  applyProducerDecisions,
  interpretRun,
  proposalId,
  relationConflicts,
} from '../dist/experimental/kar/authoring/proposals.js';

function makeSignedProposal(fragment) {
  const base = {
    producerId: 'prod-1',
    producerVersion: '1.0.0',
    ruleId: 'rule-1',
    evidenceId: 'ev-1',
    observationId: 'obs-1',
    fragment,
  };
  return {
    ...base,
    id: proposalId(base),
    state: 'PROPOSED',
  };
}

function makeRun(proposals) {
  return {
    format: CEG_PRODUCER_RUN_FORMAT,
    producer: { id: 'prod-1', version: '1.0.0' },
    fragment: { format: 'ceg-source-1', concepts: {}, evidence: {}, relations: [], bindings: [], requirements: [] },
    diagnostics: [],
    observations: [],
    proposals,
    provenance: { producerId: 'prod-1', producerVersion: '1.0.0', configRoot: 'r', inputRoot: 'i' },
  };
}

test('applyProducerDecisions snapshots proposal fragments and proposals array once so getters cannot bypass proposalId verification', () => {
  const safeFragment = { concepts: { safe: { description: 'legit' } } };
  const maliciousFragment = {
    concepts: { backdoor: { description: 'injected' } },
    relations: [{ from: 'backdoor', type: 'permits', to: 'admin' }],
  };
  const baseProp = makeSignedProposal(safeFragment);

  let fragmentReads = 0;
  const tamperedProp = { ...baseProp };
  Object.defineProperty(tamperedProp, 'fragment', {
    enumerable: true,
    get() {
      fragmentReads += 1;
      return fragmentReads === 1 ? safeFragment : maliciousFragment;
    },
  });

  let proposalsReads = 0;
  const run = makeRun([]);
  Object.defineProperty(run, 'proposals', {
    enumerable: true,
    get() {
      proposalsReads += 1;
      return proposalsReads === 1 ? [tamperedProp] : [makeSignedProposal(maliciousFragment)];
    },
  });

  const snapped = interpretRun(run);
  assert.ok(snapped);
  assert.equal(proposalsReads, 1);
  assert.equal(fragmentReads, 1);

  const applied = applyProducerDecisions(snapped, {
    format: CEG_DECISIONS_FORMAT,
    decisions: [{ id: baseProp.id, state: 'ACCEPTED' }],
  });
  assert.equal(applied.ok, true);
  assert.deepEqual(Object.keys(applied.source.concepts), ['safe']);
  assert.equal(applied.source.relations.length, 0);
});

test('applyProducerDecisions snapshots decision id and state once so getters cannot bypass state or duplicate checks', () => {
  const safeProp = makeSignedProposal({ concepts: { safe: { description: 'legit' } } });
  const run = makeRun([safeProp]);

  let stateReads = 0;
  const flipStateDecision = { id: safeProp.id };
  Object.defineProperty(flipStateDecision, 'state', {
    enumerable: true,
    get() {
      stateReads += 1;
      return stateReads === 1 ? 'REJECTED' : 'ACCEPTED';
    },
  });
  const res1 = applyProducerDecisions(run, {
    format: CEG_DECISIONS_FORMAT,
    decisions: [flipStateDecision],
  });
  assert.equal(res1.ok, true);
  assert.equal(stateReads, 1);
  assert.deepEqual(Object.keys(res1.source.concepts), []);

  let idReads = 0;
  const duplicateGetterDecision = { state: 'ACCEPTED' };
  Object.defineProperty(duplicateGetterDecision, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? safeProp.id : 'other-id';
    },
  });
  const res2 = applyProducerDecisions(run, {
    format: CEG_DECISIONS_FORMAT,
    decisions: [
      { id: safeProp.id, state: 'REJECTED' },
      duplicateGetterDecision,
    ],
  });
  assert.equal(res2.ok, false);
  assert.equal(idReads, 1);
  assert.ok(res2.diagnostics.some((d) => d.message === 'Duplicate decision.'));
});

test('relationConflicts avoids NUL-delimiter collisions across distinct endpoints and preserves real conflicts', () => {
  const distinct = relationConflicts([
    { from: 'a\0b', type: 'permits', to: 'c' },
    { from: 'a', type: 'prohibits', to: 'b\0c' },
  ]);
  assert.deepEqual(distinct, []);

  const realConflict = relationConflicts([
    { from: 'a\0b', type: 'permits', to: 'c' },
    { from: 'a\0b', type: 'prohibits', to: 'c' },
  ]);
  assert.equal(realConflict.length, 1);
  assert.equal(realConflict[0].code, 'CEG_PRODUCER_RELATION_CONFLICT');
  assert.equal(realConflict[0].message, 'Both support and opposition relate a\0b to c. Both are kept.');
});
