import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createOntologyCegProducer,
  runOntologyProducer,
} from '../dist/experimental/kar/authoring/ontology.js';

const validOntology = {
  links: [{ concept: 'a', evidence: 'e1' }],
};

const validMapping = {
  format: 'ceg-ontology-map-1',
  bindings: { path: 'links', concept: 'concept', evidence: 'evidence' },
};

test('runOntologyProducer fails closed on null input, ignores inherited auto flag, and rejects malformed catalogs without throwing', () => {
  const nullRes = runOntologyProducer(null);
  assert.equal(nullRes.ok, false);
  assert.equal(nullRes.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');

  // Prototype-inherited auto: true must not silently escalate NEEDS_REVIEW -> ACCEPTED.
  const inheritedAuto = Object.assign(Object.create({ auto: true }), {
    ontology: validOntology,
    mapping: validMapping,
  });
  const ran = runOntologyProducer(inheritedAuto);
  assert.equal(ran.ok, true);
  assert.equal(ran.run.proposals.every((p) => p.state === 'NEEDS_REVIEW'), true);

  // Malformed catalog must fail closed with diagnostic instead of crashing or writing undefined roots.
  for (const badCatalog of [{}, { objects: null }, { objects: [], stateRoot: 123 }]) {
    const badRes = runOntologyProducer({
      ontology: validOntology,
      mapping: validMapping,
      catalog: badCatalog,
    });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.diagnostics.some((d) => d.code === 'CEG_PRODUCER_OUTPUT_INVALID'), true);
  }
});

test('createOntologyCegProducer rejects null options and ignores inherited auto/image fields', async () => {
  assert.throws(() => createOntologyCegProducer(null), /options must be an object/i);
  const producer = createOntologyCegProducer(
    Object.assign(Object.create({ auto: true }), {
      ontology: validOntology,
      mapping: validMapping,
    }),
  );
  const fragment = await producer.produce(undefined);
  assert.deepEqual(fragment.concepts, {});
});
