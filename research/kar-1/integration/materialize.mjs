import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalize } from '../dist/index.js';
import { createPilotImage, projectKnowledgeImage, runKar } from './adapter.mjs';
import { SCENARIOS, buildPlan } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixtureRoot = path.join(here, 'fixtures');

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

function assertSafeSegment(value, label) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value === '.' ||
    value === '..' ||
    !SAFE_SEGMENT.test(value)
  ) {
    throw new Error(`Invalid fixture ${label}: ${String(value)}`);
  }
  return value;
}

function requireLabeledId(byLabel, label, context) {
  if (!(byLabel instanceof Map) || typeof label !== 'string') {
    throw new Error(`Invalid label reference in ${context}.`);
  }
  const entry = byLabel.get(label);
  if (!entry || typeof entry.id !== 'string') {
    throw new Error(`Unknown evidence label "${label}" in ${context}.`);
  }
  return entry.id;
}

export function materializeScenario(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new TypeError('materializeScenario requires a scenario object.');
  }
  assertSafeSegment(spec.id, 'scenario id');
  if (
    !Array.isArray(spec.documents) ||
    !Array.isArray(spec.nodes) ||
    !Array.isArray(spec.relations) ||
    !Array.isArray(spec.bindings)
  ) {
    throw new TypeError('materializeScenario requires documents, nodes, relations, and bindings arrays.');
  }
  const seenLabels = new Set();
  for (const document of spec.documents) {
    if (!document || typeof document.label !== 'string' || document.label.length === 0) {
      throw new Error('materializeScenario document requires a non-empty label.');
    }
    if (seenLabels.has(document.label)) {
      throw new Error(`Duplicate document label in scenario ${spec.id}: ${document.label}`);
    }
    seenLabels.add(document.label);
  }
  const image = createPilotImage(spec.documents);
  const projection = projectKnowledgeImage(image);
  const byLabel = new Map(image.objects.map((object) => [object.meta.label, object]));
  for (const document of spec.documents) {
    if (!byLabel.has(document.label)) throw new Error(`missing object for ${document.label}`);
  }
  const graph = {
    version: 1,
    knowledgeRoot: projection.knowledgeRoot,
    provenance: { producer: 'hand', note: `kar-sidecar:${spec.id}` },
    nodes: spec.nodes.map((id) => ({ id })),
    relations: spec.relations.map((relation) => ({ ...relation })),
    bindings: spec.bindings.map((binding) => {
      const row = {
        id: binding.id,
        nodeId: binding.nodeId,
        evidenceId: requireLabeledId(byLabel, binding.evidence, `binding ${binding.id}`),
        requirements: [...binding.requirements],
      };
      if (binding.authority !== undefined) row.authority = binding.authority;
      if (binding.unauthorized === true) row.unauthorized = true;
      if (binding.validFrom !== undefined) row.validFrom = binding.validFrom;
      if (binding.validUntil !== undefined) row.validUntil = binding.validUntil;
      if (binding.provenance !== undefined) row.provenance = binding.provenance;
      return row;
    }),
  };
  const sidecar = {
    version: 1,
    kind: 'kar-committed-evidence-graph',
    semantics: 'kar-1-research-1',
    stateRoot: image.stateRoot,
    objectRoot: projection.objectRoot,
    commitDigest: projection.commitDigest,
    knowledgeRoot: projection.knowledgeRoot,
    graph,
  };
  return { spec, image, projection, byLabel, graph, sidecar };
}

export function selectedIds(built, selection) {
  if (!selection || !Array.isArray(selection.labels)) {
    throw new TypeError('selectedIds requires selection.labels array.');
  }
  const sorted = selection.labels
    .map((label) => requireLabeledId(built?.byLabel, label, 'selectedIds'))
    .sort();
  if (selection.kind === 'lex-min') return sorted.length > 0 ? [sorted[0]] : [];
  return sorted;
}

export function frontierIds(built, frontiers) {
  if (!frontiers || typeof frontiers !== 'object') {
    throw new TypeError('frontierIds requires a frontiers object.');
  }
  const mapList = (frontier) => {
    const list = frontiers[frontier];
    if (!Array.isArray(list)) {
      throw new TypeError(`frontierIds requires an array for ${frontier}.`);
    }
    return list
      .map((label) => requireLabeledId(built?.byLabel, label, `frontierIds.${frontier}`))
      .sort();
  };
  return {
    F_S: mapList('F_S'),
    F_O: mapList('F_O'),
    F_Q: mapList('F_Q'),
    F_T: mapList('F_T'),
    F_A: mapList('F_A'),
  };
}

export function runScenarioCase(built, caseSpec) {
  const plan = buildPlan(built.spec, caseSpec.patch);
  const envelope = runKar(built.image.bytes, built.sidecar, built.spec.query, plan);
  return { plan, envelope };
}

export function normalizedCase(built, caseSpec, plan, envelope) {
  return {
    name: caseSpec.name,
    scenario: built.spec.id,
    image: built.projection.image,
    graph: built.graph,
    query: built.spec.query,
    plan,
    stateRoot: built.image.stateRoot,
    status: envelope.kar.status,
    evidenceIds: envelope.kar.evidenceIds,
    choices: envelope.kar.choices,
    frontiers: envelope.kar.frontiers,
    witnesses: envelope.kar.witnesses,
    decision: envelope.kar.decision,
    roots: envelope.kar.roots,
  };
}

export function writeFixtures(scenarios = SCENARIOS) {
  if (!Array.isArray(scenarios)) {
    throw new TypeError('writeFixtures requires an array of scenarios.');
  }
  fs.mkdirSync(fixtureRoot, { recursive: true });
  const normalizedDir = path.join(fixtureRoot, 'normalized');
  fs.mkdirSync(normalizedDir, { recursive: true });
  const written = [];
  for (const spec of scenarios) {
    const built = materializeScenario(spec);
    const safeId = assertSafeSegment(spec.id, 'scenario id');
    const dir = path.join(fixtureRoot, safeId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'knowledge.knolo'), built.image.bytes);
    fs.writeFileSync(path.join(dir, 'knowledge.kar.json'), `${JSON.stringify(built.sidecar, null, 2)}\n`);
    fs.writeFileSync(path.join(dir, 'query.txt'), `${spec.query}\n`);
    for (const caseSpec of spec.cases) {
      const safeCase = assertSafeSegment(caseSpec.name, 'case name');
      const { plan, envelope } = runScenarioCase(built, caseSpec);
      const record = normalizedCase(built, caseSpec, plan, envelope);
      fs.writeFileSync(path.join(normalizedDir, `${safeCase}.json`), `${JSON.stringify(record, null, 2)}\n`);
      fs.writeFileSync(path.join(dir, `${safeCase}.plan.json`), `${JSON.stringify(plan, null, 2)}\n`);
      written.push({ built, caseSpec, plan, envelope, record, canonical: canonicalize(envelope.kar) });
    }
  }
  return written;
}
