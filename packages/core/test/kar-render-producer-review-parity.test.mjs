import assert from 'node:assert/strict';
import test from 'node:test';
import {
  proposalId,
  renderProducerReview,
} from '../dist/experimental/kar/authoring/proposals.js';

function makeProposal(fields) {
  return {
    ...fields,
    id: proposalId({
      producerId: fields.producerId,
      producerVersion: fields.producerVersion,
      ruleId: fields.ruleId,
      evidenceId: fields.evidenceId,
      observationId: fields.observationId,
      fragment: fields.fragment,
    }),
  };
}

function baseRun(overrides = {}) {
  return {
    format: 'ceg-producer-run-1',
    producer: { id: 'test-producer', version: '1.0.0' },
    fragment: { version: 'ceg-source-1', concepts: {} },
    diagnostics: [],
    observations: [],
    proposals: [],
    provenance: {
      producerId: 'test-producer',
      producerVersion: '1.0.0',
      domainPackId: 'pack-1',
      domainPackRoot: 'root-1',
      configRoot: 'cfg-1',
      inputRoot: 'in-1',
    },
    ...overrides,
  };
}

test('renderProducerReview renders linked observations, duplicate IDs (first-match), missing observationId, unreferenced observations, and aliases', () => {
  const propLinked = makeProposal({
    state: 'PROPOSED',
    producerId: 'test-producer',
    producerVersion: '1.0.0',
    ruleId: 'rule-1',
    evidenceId: 'ev-1',
    observationId: 'obs-1',
    policyClass: 'NEEDS_REVIEW',
    confidence: 0.85,
    fragment: {
      concepts: { alpha: {}, beta: {} },
      relations: [{ from: 'alpha', type: 'permits', to: 'beta' }],
    },
  });
  const propDup = makeProposal({
    state: 'ACCEPTED',
    producerId: 'test-producer',
    producerVersion: '1.0.0',
    ruleId: 'rule-dup',
    evidenceId: 'ev-dup-a',
    observationId: 'obs-dup',
    fragment: {
      concepts: { gamma: {} },
    },
  });
  const propNoObsId = makeProposal({
    state: 'REJECTED',
    producerId: 'test-producer',
    producerVersion: '1.0.0',
    ruleId: 'rule-no-obs',
    reason: 'explicit-proposal-reason',
    fragment: {
      concepts: { delta: {} },
    },
  });
  const propDanglingObs = makeProposal({
    state: 'NEEDS_REVIEW',
    producerId: 'test-producer',
    producerVersion: '1.0.0',
    evidenceId: 'ev-missing',
    observationId: 'obs-does-not-exist',
    fragment: {
      concepts: {},
    },
  });

  const run = baseRun({
    observations: [
      {
        id: 'obs-1',
        evidenceId: 'ev-1',
        producerId: 'test-producer',
        producerVersion: '1.0.0',
        ruleId: 'rule-1',
        excerpt: 'First excerpt for obs-1',
        reason: 'obs-reason-1',
      },
      {
        id: 'obs-dup',
        evidenceId: 'ev-dup-a',
        producerId: 'test-producer',
        producerVersion: '1.0.0',
        ruleId: 'rule-dup-a',
        excerpt: 'First duplicate observation excerpt',
        reason: 'first-dup-reason',
      },
      {
        id: 'obs-dup',
        evidenceId: 'ev-dup-b',
        producerId: 'test-producer',
        producerVersion: '1.0.0',
        ruleId: 'rule-dup-b',
        excerpt: 'Second duplicate observation excerpt',
        reason: 'second-dup-reason',
      },
      {
        id: 'obs-unreferenced',
        evidenceId: 'ev-unref',
        producerId: 'test-producer',
        producerVersion: '1.0.0',
        ruleId: 'rule-unref',
        policyClass: 'OBSERVATION_ONLY',
        reason: 'unreferenced-reason',
        excerpt: 'Unreferenced observation text',
      },
    ],
    proposals: [propLinked, propDup, propNoObsId, propDanglingObs],
    aliases: [{ phrase: 'termination notice', concept: 'notice' }],
  });

  const expected = [
    'CEG PRODUCER REVIEW',
    'producer   test-producer 1.0.0',
    'domain     pack-1 root-1',
    'proposals  4',
    '',
    'PROPOSAL',
    propLinked.id,
    'state      PROPOSED',
    'relation   alpha permits beta',
    'concepts   alpha, beta',
    'evidence   ev-1',
    'text       First excerpt for obs-1',
    'producer   test-producer',
    'policy     NEEDS_REVIEW',
    'reason     obs-reason-1',
    'confidence 0.85',
    'decision   ACCEPTED or REJECTED in a ceg-decisions-1 file',
    '',
    'PROPOSAL',
    propDup.id,
    'state      ACCEPTED',
    'concepts   gamma',
    'evidence   ev-dup-a',
    'text       First duplicate observation excerpt',
    'producer   test-producer',
    'reason     first-dup-reason',
    'decision   ACCEPTED or REJECTED in a ceg-decisions-1 file',
    '',
    'PROPOSAL',
    propNoObsId.id,
    'state      REJECTED',
    'concepts   delta',
    'producer   test-producer',
    'reason     explicit-proposal-reason',
    'decision   ACCEPTED or REJECTED in a ceg-decisions-1 file',
    '',
    'PROPOSAL',
    propDanglingObs.id,
    'state      NEEDS_REVIEW',
    'evidence   ev-missing',
    'producer   test-producer',
    'reason     (none)',
    'decision   ACCEPTED or REJECTED in a ceg-decisions-1 file',
    '',
    'OBSERVATION',
    'obs-unreferenced',
    'evidence   ev-unref',
    'policy     OBSERVATION_ONLY',
    'reason     unreferenced-reason',
    'text       Unreferenced observation text',
    '',
    'ALIAS PROPOSALS',
    'termination notice -> notice',
  ].join('\n');

  assert.equal(renderProducerReview(run), expected);
});

test('renderProducerReview returns invalid message for non-run inputs', () => {
  assert.equal(
    renderProducerReview(null),
    'CEG PRODUCER REVIEW\ninvalid producer run'
  );
  assert.equal(
    renderProducerReview({ format: 'wrong' }),
    'CEG PRODUCER REVIEW\ninvalid producer run'
  );
});
