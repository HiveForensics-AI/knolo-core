import assert from 'node:assert/strict';
import test from 'node:test';
import { createOntologyCegProducer, explainCegProposal, runOntologyProducer } from '../dist/experimental/kar/authoring/index.js';

const PROTOTYPE_NAMES = ['toString', 'valueOf', 'hasOwnProperty', 'toLocaleString'];
const BINDINGS = { path: 'links', concept: 'concept', evidence: 'evidence' };
const BINDING_MAPPING = { format: 'ceg-ontology-map-1', bindings: BINDINGS };

test('runOntologyProducer ignores inherited Object.prototype entries for binding lookups', async () => {
  for (const key of PROTOTYPE_NAMES) {
    const ran = runOntologyProducer({ ontology: { links: [{ concept: key, evidence: key }] }, mapping: BINDING_MAPPING, auto: true });
    assert.equal(ran.ok, true, `expected ${key} binding to succeed`);
    const proposal = ran.run.proposals[0];
    assert.equal(proposal.evidenceId, key);
    assert.equal(Object.prototype.hasOwnProperty.call(proposal.fragment.concepts, key), true);
    assert.deepEqual(proposal.fragment.concepts[key], {});
    assert.equal(Object.prototype.hasOwnProperty.call(proposal.fragment.evidence, key), true);
    assert.deepEqual(proposal.fragment.evidence[key], { objectId: key });
    assert.equal(explainCegProposal(ran.run, proposal.id).ok, true);
  }
  const produced = await createOntologyCegProducer({
    ontology: { links: [{ concept: 'toString', evidence: 'valueOf' }] },
    mapping: BINDING_MAPPING,
    auto: true,
  }).produce({});
  assert.deepEqual(produced.bindings[0], { concept: 'toString', evidence: 'valueOf', requirements: [] });
});

test('runOntologyProducer preserves own concepts and objectId/source evidence named like prototype keys', () => {
  const objectId = 'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const byId = runOntologyProducer({
    ontology: { nodes: [{ id: 'toString', label: 'Stringifier' }], docs: [{ alias: 'toString', objectId }], links: [{ concept: 'toString', evidence: 'toString' }] },
    mapping: { format: 'ceg-ontology-map-1', concepts: { path: 'nodes', name: 'id', label: 'label' }, evidence: { path: 'docs', alias: 'alias', objectId: 'objectId' }, bindings: BINDINGS },
    auto: true,
  });
  assert.equal(byId.ok, true, JSON.stringify(byId.diagnostics));
  const idBinding = byId.run.proposals.find((item) => item.fragment.bindings?.length);
  assert.equal(idBinding?.evidenceId, objectId);
  assert.deepEqual(idBinding?.fragment.concepts.toString, { label: 'Stringifier' });
  assert.deepEqual(idBinding?.fragment.evidence.toString, { objectId });

  const bySource = runOntologyProducer({
    ontology: { docs: [{ alias: 'toString', source: 'terms.md' }], links: [{ concept: 'toString', evidence: 'toString' }] },
    mapping: { format: 'ceg-ontology-map-1', evidence: { path: 'docs', alias: 'alias', source: 'source' }, bindings: BINDINGS },
    auto: true,
  });
  assert.equal(bySource.ok, true, JSON.stringify(bySource.diagnostics));
  const srcBinding = bySource.run.proposals.find((item) => item.fragment.bindings?.length);
  assert.equal(srcBinding?.evidenceId, 'toString');
  assert.deepEqual(srcBinding?.fragment.evidence.toString, { source: 'terms.md' });
});

test('runOntologyProducer requires an own format property and isolates mapping normalization', async () => {
  for (const bad of [null, [], Object.assign([], { format: 'ceg-ontology-map-1' })]) {
    const rejected = runOntologyProducer({ ontology: {}, mapping: bad });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(rejected.diagnostics[0].path, 'mapping');
  }
  for (const format of ['ceg-ontology-map-1', 'ceg-import-map-1']) {
    const rejected = runOntologyProducer({ ontology: { nodes: [{ id: 'a' }] }, mapping: Object.create({ format, concepts: { path: 'nodes', name: 'id' } }) });
    assert.equal(rejected.ok, false);
    assert.equal(rejected.diagnostics[0].code, 'CEG_PRODUCER_OUTPUT_INVALID');
    assert.equal(rejected.diagnostics[0].path, 'mapping.format');
  }
  await assert.rejects(() => createOntologyCegProducer({ ontology: {}, mapping: Object.create({ format: 'ceg-ontology-map-1' }) }).produce({}), /CEG_PRODUCER_OUTPUT_INVALID/);

  let formatReads = 0;
  const fromGetter = runOntologyProducer({
    ontology: { nodes: [{ id: 'once' }] },
    mapping: {
      get format() {
        formatReads += 1;
        return 'ceg-ontology-map-1';
      },
      concepts: { path: 'nodes', name: 'id' },
    },
    auto: true,
  });
  assert.equal(fromGetter.ok, true, JSON.stringify(fromGetter.diagnostics));
  assert.equal(formatReads, 1);
  assert.deepEqual(fromGetter.run.fragment.concepts.once, {});

  const nullProto = Object.assign(Object.create(null), { format: 'ceg-ontology-map-1', concepts: { path: 'nodes', name: 'id' } });
  const accepted = runOntologyProducer({ ontology: { nodes: [{ id: 'ok' }] }, mapping: nullProto, auto: true });
  assert.equal(accepted.ok, true, JSON.stringify(accepted.diagnostics));
  assert.deepEqual(accepted.run.fragment.concepts.ok, {});

  Object.prototype.concepts = { path: 'nodes', name: 'id' };
  try {
    const isolated = runOntologyProducer({ ontology: { nodes: [{ id: 'leaked' }] }, mapping: Object.assign(Object.create(null), { format: 'ceg-ontology-map-1' }), auto: true });
    assert.equal(isolated.ok, true, JSON.stringify(isolated.diagnostics));
    assert.deepEqual(isolated.run.fragment.concepts, {});
  } finally {
    delete Object.prototype.concepts;
  }
});
