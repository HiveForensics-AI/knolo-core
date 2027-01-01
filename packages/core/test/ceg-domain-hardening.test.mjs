import assert from 'node:assert/strict';
import test from 'node:test';
import {
  interpretDomainPack,
  regexIsSafe,
  resolveProducerLimits,
} from '../dist/experimental/kar/authoring/domain.js';

function basePack(overrides = {}) {
  return {
    format: 'ceg-domain-1',
    id: 'test-pack',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'contract' }],
    relations: ['supports'],
    rules: [],
    planTemplates: {},
    ...overrides,
  };
}

test('interpretDomainPack handles null concepts without crashing and rejects sparse phrases/requirements', () => {
  const withNull = interpretDomainPack(basePack({ concepts: [null] }));
  assert.equal(withNull.ok, false);
  assert.ok(withNull.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID'));

  const sparsePhrases = [];
  sparsePhrases[0] = 'ok';
  sparsePhrases[2] = 'also';
  const withSparsePhrases = interpretDomainPack(
    basePack({ concepts: [{ name: 'contract', phrases: sparsePhrases }] })
  );
  assert.equal(withSparsePhrases.ok, false);
  assert.ok(withSparsePhrases.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID'));

  const sparseReqs = ['req-1'];
  sparseReqs[2] = 'req-2';
  const withSparseReqs = interpretDomainPack(
    basePack({
      rules: [
        {
          id: 'r1',
          kind: 'phrase',
          pattern: 'clause',
          binding: { concept: 'contract', requirements: sparseReqs },
        },
      ],
    })
  );
  assert.equal(withSparseReqs.ok, false);
  assert.ok(withSparseReqs.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID'));
});

test('interpretDomainPack rejects reserved rule.metadata keys, non-boolean autoAccept, bad queryTerm, and clones limits', () => {
  const protoMeta = interpretDomainPack(
    basePack({
      rules: [
        {
          id: 'r1',
          kind: 'metadata',
          metadata: JSON.parse('{"__proto__":"contract"}'),
        },
      ],
    })
  );
  assert.equal(protoMeta.ok, false);
  assert.ok(protoMeta.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID'));

  const badAutoAccept = interpretDomainPack(
    basePack({
      rules: [{ id: 'r1', kind: 'phrase', pattern: 'clause', autoAccept: 'true' }],
    })
  );
  assert.equal(badAutoAccept.ok, false);
  assert.ok(badAutoAccept.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID'));

  const badQueryTerm = interpretDomainPack(
    basePack({
      planTemplates: {
        p1: {
          version: 'kar-plan-1',
          anchor: { mode: 'supplied', concept: 'contract', queryTerm: 123 },
          depth: 1,
          frontierMap: {},
        },
      },
    })
  );
  assert.equal(badQueryTerm.ok, false);
  assert.ok(badQueryTerm.diagnostics.some((d) => d.code === 'CEG_DOMAIN_PLAN_INVALID'));

  const mutableLimits = { maxRules: 10 };
  const okPack = interpretDomainPack(basePack({ limits: mutableLimits }));
  assert.equal(okPack.ok, true);
  mutableLimits.maxRules = 999999;
  assert.equal(okPack.pack.limits.maxRules, 10);

  for (const badOverride of [null, [], 42, '10', true]) {
    const res = resolveProducerLimits(badOverride);
    assert.equal(res.severity, 'error');
    assert.equal(res.code, 'CEG_DOMAIN_INVALID');
  }
});

test('regexIsSafe rejects non-strings, unclosed character classes, trailing escapes, and invalid regex syntax', () => {
  for (const badPattern of [null, undefined, 42, '[abc', '[(a+)+', 'abc\\', '*', 'a{2,1}']) {
    assert.equal(regexIsSafe(badPattern), false, `expected unsafe: ${String(badPattern)}`);
  }
  assert.equal(regexIsSafe('[a-z]+\\s+contract'), true);
});

test('regexIsSafe treats "(?:" as group syntax and still rejects quantifiers inside a quantified group', () => {
  for (const safe of ['effective(?: on| from)?', '(?:may|shall)+ terminate', '((?:may|shall) not)?', '(?:a[*+?]){2}']) {
    assert.equal(regexIsSafe(safe), true, `expected safe: ${safe}`);
  }
  for (const nested of ['(?:a+)+', '(?:a?)*', '((?:a+))+', '(?:(?:a|b)*c)+', '(?:a{2})+']) {
    assert.equal(regexIsSafe(nested), false, `expected unsafe: ${nested}`);
  }
});
