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
    ran.run.observations.map((obs) => ({ ruleId: obs.ruleId, excerpt: obs.excerpt })),
    [{ ruleId: 'r-ci', excerpt: 'CONTRACT' }]
  );
});
