import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretDomainPack } from '../dist/experimental/kar/authoring/domain.js';

function packWithRules(rules) {
  return {
    format: 'ceg-domain-1',
    id: 'condition-main-test',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'agreement' }, { name: 'exception' }],
    relations: ['qualifies'],
    rules,
    planTemplates: {},
  };
}

test('interpretDomainPack rejects condition-main clause with autoAccept: true when policyClass is omitted', () => {
  const implicit = interpretDomainPack(
    packWithRules([
      {
        id: 'cond-implicit.v1',
        kind: 'clause',
        pattern: 'condition-main',
        autoAccept: true,
        relation: { from: 'agreement', type: 'qualifies', to: 'exception' },
      },
    ])
  );
  assert.equal(implicit.ok, false);
  assert.ok(
    implicit.diagnostics.some(
      (d) =>
        d.code === 'CEG_DOMAIN_INVALID' &&
        d.path === 'rules[0].autoAccept' &&
        d.message.includes('condition-main')
    )
  );

  const explicit = interpretDomainPack(
    packWithRules([
      {
        id: 'cond-explicit.v1',
        kind: 'clause',
        pattern: 'condition-main',
        autoAccept: true,
        policyClass: 'AUTO_ACCEPT',
        relation: { from: 'agreement', type: 'qualifies', to: 'exception' },
      },
    ])
  );
  assert.equal(explicit.ok, false);
  assert.ok(
    explicit.diagnostics.some(
      (d) =>
        d.code === 'CEG_DOMAIN_INVALID' &&
        d.path === 'rules[0].policyClass' &&
        d.message.includes('condition-main')
    )
  );
});

test('interpretDomainPack accepts condition-main clause when autoAccept is false or omitted', () => {
  const autoAcceptFalse = interpretDomainPack(
    packWithRules([
      {
        id: 'cond-false.v1',
        kind: 'clause',
        pattern: 'condition-main',
        autoAccept: false,
        relation: { from: 'agreement', type: 'qualifies', to: 'exception' },
      },
    ])
  );
  assert.equal(autoAcceptFalse.ok, true, JSON.stringify(autoAcceptFalse.diagnostics));

  const autoAcceptOmitted = interpretDomainPack(
    packWithRules([
      {
        id: 'cond-omitted.v1',
        kind: 'clause',
        pattern: 'condition-main',
        relation: { from: 'agreement', type: 'qualifies', to: 'exception' },
      },
    ])
  );
  assert.equal(autoAcceptOmitted.ok, true, JSON.stringify(autoAcceptOmitted.diagnostics));

  const needsReview = interpretDomainPack(
    packWithRules([
      {
        id: 'cond-review.v1',
        kind: 'clause',
        pattern: 'condition-main',
        autoAccept: false,
        policyClass: 'NEEDS_REVIEW',
        relation: { from: 'agreement', type: 'qualifies', to: 'exception' },
      },
    ])
  );
  assert.equal(needsReview.ok, true, JSON.stringify(needsReview.diagnostics));
});
