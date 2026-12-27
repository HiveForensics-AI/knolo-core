import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { compileCegSource } from '../dist/kar/authoring/index.js';

test('compileCegSource rejects empty binding provenance instead of diverging ids or allowing duplicate bindings', () => {
  const image = createKnowledgeImageV5({
    actor: 'test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Contract allows termination.'),
        meta: { source: 'policy.md' },
      },
    ],
  });

  const baseSource = {
    format: 'ceg-source-1',
    concepts: { terminate: { label: 'Terminate' } },
    evidence: {
      e1: { objectId: image.objects[0].id },
      e2: { objectId: image.objects[0].id },
    },
    relations: [],
    requirements: ['notice'],
  };

  // Empty string provenance must fail closed with CEG_SOURCE_INVALID instead of hashing "" and omitting the field.
  const emptyProv = compileCegSource({
    image: image.bytes,
    source: {
      ...baseSource,
      bindings: [
        {
          concept: 'terminate',
          evidence: 'e1',
          requirements: ['notice'],
          provenance: '',
        },
      ],
    },
  });
  assert.equal(emptyProv.ok, false);
  assert.equal(emptyProv.diagnostics[0].code, 'CEG_SOURCE_INVALID');

  // Duplicate bindings cannot be smuggled by pairing omitted provenance with empty provenance.
  const dupSmuggle = compileCegSource({
    image: image.bytes,
    source: {
      ...baseSource,
      bindings: [
        { concept: 'terminate', evidence: 'e1', requirements: ['notice'] },
        {
          concept: 'terminate',
          evidence: 'e2',
          requirements: ['notice'],
          provenance: '',
        },
      ],
    },
  });
  assert.equal(dupSmuggle.ok, false);

  // Valid non-empty provenance still compiles cleanly.
  const valid = compileCegSource({
    image: image.bytes,
    source: {
      ...baseSource,
      bindings: [
        {
          concept: 'terminate',
          evidence: 'e1',
          requirements: ['notice'],
          provenance: 'clause-4.2',
        },
      ],
    },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.sidecar.graph.bindings[0].provenance, 'clause-4.2');
});
