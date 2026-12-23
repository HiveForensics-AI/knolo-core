import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  interpretDomainPack,
  runRuleProducer,
} from '../dist/experimental/kar/authoring/index.js';

test('runRuleProducer applies case-insensitive regex flag when ignoreCase is true', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The CONTRACT allows termination.'),
        meta: { source: 'policy.md' },
      },
    ],
  });

  const interpreted = interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'regex-ignore-case-pack',
    version: '1',
    conceptKinds: [{ id: 'clause', label: 'Clause' }],
    concepts: [{ name: 'contract', kind: 'clause', label: 'Contract' }],
    relations: [],
    rules: [
      {
        id: 'r-ci',
        autoAccept: true,
        kind: 'phrase',
        pattern: 'contract',
        patternMode: 'regex',
        ignoreCase: true,
        concept: 'contract',
      },
      {
        id: 'r-cs',
        autoAccept: true,
        kind: 'phrase',
        pattern: 'contract',
        patternMode: 'regex',
        ignoreCase: false,
        concept: 'contract',
      },
    ],
    planTemplates: {},
  });
  assert.equal(interpreted.ok, true);

  const ran = runRuleProducer({ image: image.bytes, pack: interpreted.pack });
  assert.equal(ran.ok, true);
  assert.deepEqual(
    ran.run.observations.map((obs) => ({
      ruleId: obs.ruleId,
      excerpt: obs.excerpt,
    })),
    [{ ruleId: 'r-ci', excerpt: 'CONTRACT' }]
  );
});

test('runRuleProducer preserves Unicode mode (giu) for ignoreCase regex rules', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Unit \u212A and Café'),
        meta: { source: 'unicode.md' },
      },
    ],
  });

  const interpreted = interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'regex-ignore-case-unicode-pack',
    version: '1',
    conceptKinds: [{ id: 'term', label: 'Term' }],
    concepts: [{ name: 'kelvin', kind: 'term', label: 'Kelvin' }],
    relations: [],
    rules: [
      {
        id: 'r-kelvin',
        autoAccept: true,
        kind: 'phrase',
        pattern: '\\bk\\b',
        patternMode: 'regex',
        ignoreCase: true,
        concept: 'kelvin',
      },
      {
        id: 'r-prop-escape',
        autoAccept: true,
        kind: 'phrase',
        pattern: 'caf\\p{L}+',
        patternMode: 'regex',
        ignoreCase: true,
        concept: 'kelvin',
      },
    ],
    planTemplates: {},
  });
  assert.equal(interpreted.ok, true);

  const ran = runRuleProducer({ image: image.bytes, pack: interpreted.pack });
  assert.equal(ran.ok, true);
  assert.deepEqual(
    ran.run.observations.map((obs) => ({
      ruleId: obs.ruleId,
      excerpt: obs.excerpt,
    })),
    [
      { ruleId: 'r-kelvin', excerpt: '\u212A' },
      { ruleId: 'r-prop-escape', excerpt: 'Café' },
    ]
  );
});
