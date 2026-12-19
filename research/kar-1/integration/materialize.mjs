import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalize } from '../dist/index.js';
import { createPilotImage, projectKnowledgeImage, runKar } from './adapter.mjs';
import { SCENARIOS, buildPlan } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const fixtureRoot = path.join(here, 'fixtures');

const ownProp = Object.prototype.hasOwnProperty;
const FRONTIER_KEYS = ['F_S', 'F_O', 'F_Q', 'F_T', 'F_A'];
const MAX_MATERIALIZE_ITEMS = 100_000;
const MAX_TOTAL_MATERIALIZE_ITEMS = 200_000;

function createItemBudget() {
  return { remaining: MAX_TOTAL_MATERIALIZE_ITEMS };
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function isObjectRecord(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value) {
  if (!isObjectRecord(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto === null || proto === Object.prototype) return true;
    // Cross-realm plain objects (e.g. vm contexts) have their realm's
    // Object.prototype, whose own prototype is null.
    return Object.getPrototypeOf(proto) === null;
  } catch {
    return false;
  }
}

function safeOwnRead(record, key, context) {
  if (!isObjectRecord(record)) {
    throw new TypeError(`expected object record for ${context}`);
  }
  try {
    if (!ownProp.call(record, key)) {
      return { present: false, value: undefined };
    }
    return { present: true, value: record[key] };
  } catch {
    throw new TypeError(`unreadable property "${key}" on ${context}`);
  }
}

function readDenseArray(value, label, budget) {
  try {
    if (!Array.isArray(value)) {
      throw new TypeError(`expected array for ${label}`);
    }
    const length = value.length;
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new TypeError(`invalid array length for ${label}`);
    }
    if (length > MAX_MATERIALIZE_ITEMS) {
      throw new RangeError(
        `array length exceeds maximum (${MAX_MATERIALIZE_ITEMS}) for ${label}`
      );
    }
    const items = [];
    for (let index = 0; index < length; index += 1) {
      if (!ownProp.call(value, index)) {
        throw new TypeError(`sparse array not allowed for ${label}`);
      }
      if (budget) {
        if (budget.remaining <= 0) {
          throw new RangeError(
            `cumulative element budget (${MAX_TOTAL_MATERIALIZE_ITEMS}) exceeded at ${label}`
          );
        }
        budget.remaining -= 1;
      }
      items.push(value[index]);
    }
    return items;
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) throw error;
    throw new TypeError(`unreadable array for ${label}`);
  }
}

function readOwnArray(record, key, context, budget) {
  const read = safeOwnRead(record, key, context);
  if (!read.present) {
    throw new TypeError(`missing required array "${key}" on ${context}`);
  }
  return readDenseArray(read.value, `${context}.${key}`, budget);
}

function readOwnString(record, key, context, allowEmpty = false) {
  const read = safeOwnRead(record, key, context);
  if (!read.present || typeof read.value !== 'string') {
    throw new TypeError(`expected string "${key}" on ${context}`);
  }
  if (!allowEmpty && read.value.length === 0) {
    throw new TypeError(`expected non-empty string "${key}" on ${context}`);
  }
  return read.value;
}

function defineOwnDataProperty(target, key, value) {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function copyOwnRecord(record, context, budget) {
  if (!isObjectRecord(record)) {
    throw new TypeError(`expected object record for ${context}`);
  }
  let keys;
  try {
    keys = Object.keys(record);
  } catch {
    throw new TypeError(`unreadable keys on ${context}`);
  }
  if (budget) {
    if (keys.length > budget.remaining) {
      throw new RangeError(
        `cumulative element budget (${MAX_TOTAL_MATERIALIZE_ITEMS}) exceeded at ${context}`
      );
    }
    budget.remaining -= keys.length;
  }
  const copy = {};
  for (const key of keys) {
    const read = safeOwnRead(record, key, context);
    if (read.present) {
      defineOwnDataProperty(copy, key, read.value);
    }
  }
  return copy;
}

function safeMapGet(map, key, context) {
  if (map === null || typeof map !== 'object') {
    throw new TypeError(`expected Map for ${context}`);
  }
  try {
    return Map.prototype.get.call(map, key);
  } catch {
    throw new TypeError(`expected Map for ${context}`);
  }
}

function lookupEvidenceId(byLabel, label, context) {
  if (typeof label !== 'string' || label.length === 0) {
    throw new TypeError(`expected non-empty label string in ${context}`);
  }
  const entry = safeMapGet(byLabel, label, `${context}.byLabel`);
  if (!isObjectRecord(entry)) {
    throw new Error(`unknown evidence label "${label}" in ${context}`);
  }
  return readOwnString(entry, 'id', `evidence "${label}"`, true);
}

function assertSafeSegment(value, label) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value === '.' ||
    value === '..' ||
    /[\/\\\0:]/.test(value) ||
    /[\x00-\x1f\x7f]/.test(value) ||
    path.basename(value) !== value
  ) {
    const preview = typeof value === 'string' ? value : typeof value;
    throw new Error(`invalid ${label}: "${preview}"`);
  }
  return value;
}

function resolveContainedPath(baseDir, ...segments) {
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, ...segments);
  const rel = path.relative(resolvedBase, target);
  if (
    rel === '' ||
    rel === '..' ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  ) {
    throw new Error(`path escapes fixture root: "${segments.join('/')}"`);
  }
  return target;
}

function snapshotDocument(doc, index, budget) {
  const ctx = `scenario.documents[${index}]`;
  const copy = copyOwnRecord(doc, ctx, budget);
  const label = readOwnString(copy, 'label', ctx);
  const text = readOwnString(copy, 'text', ctx, true);
  const sourceRead = safeOwnRead(copy, 'source', ctx);
  const snapshot = {};
  defineOwnDataProperty(snapshot, 'label', label);
  defineOwnDataProperty(snapshot, 'text', text);
  if (sourceRead.present && sourceRead.value !== undefined) {
    defineOwnDataProperty(snapshot, 'source', sourceRead.value);
  }
  return snapshot;
}

function snapshotBinding(binding, index, budget) {
  const ctx = `scenario.bindings[${index}]`;
  const copy = copyOwnRecord(binding, ctx, budget);
  const id = readOwnString(copy, 'id', ctx);
  const nodeId = readOwnString(copy, 'nodeId', ctx);
  const evidence = readOwnString(copy, 'evidence', ctx);
  const requirements = readOwnArray(copy, 'requirements', ctx, budget).map(
    (req, reqIndex) => {
      if (typeof req !== 'string') {
        throw new TypeError(
          `invalid requirement at ${ctx}.requirements[${reqIndex}]`
        );
      }
      return req;
    }
  );
  const snapshot = { id, nodeId, evidence, requirements };
  for (const optKey of ['authority', 'validFrom', 'validUntil', 'provenance']) {
    const opt = safeOwnRead(copy, optKey, ctx);
    if (opt.present && opt.value !== undefined) {
      defineOwnDataProperty(snapshot, optKey, opt.value);
    }
  }
  const unauthorized = safeOwnRead(copy, 'unauthorized', ctx);
  if (unauthorized.present && unauthorized.value === true) {
    snapshot.unauthorized = true;
  }
  return snapshot;
}

function snapshotCaseSpec(caseSpec, index, budget) {
  const ctx = `scenario.cases[${index}]`;
  const copy = copyOwnRecord(caseSpec, ctx, budget);
  const name = assertSafeSegment(readOwnString(copy, 'name', ctx), 'case name');
  defineOwnDataProperty(copy, 'name', name);
  const patchRead = safeOwnRead(copy, 'patch', ctx);
  if (patchRead.present && patchRead.value !== undefined) {
    defineOwnDataProperty(
      copy,
      'patch',
      copyOwnRecord(patchRead.value, `${ctx}.patch`, budget)
    );
  }
  return copy;
}

function snapshotScenarioSpec(spec, options = {}) {
  const {
    requireQuery = false,
    requireCases = false,
    budget = createItemBudget(),
  } = options;
  const copy = copyOwnRecord(spec, 'scenario spec', budget);
  const id = readOwnString(copy, 'id', 'scenario spec');
  defineOwnDataProperty(copy, 'id', id);

  if (requireQuery) {
    const query = readOwnString(copy, 'query', 'scenario spec', true);
    defineOwnDataProperty(copy, 'query', query);
  } else {
    const queryRead = safeOwnRead(copy, 'query', 'scenario spec');
    if (queryRead.present && queryRead.value !== undefined) {
      if (typeof queryRead.value !== 'string') {
        throw new TypeError('expected string "query" on scenario spec');
      }
      defineOwnDataProperty(copy, 'query', queryRead.value);
    }
  }

  const rawDocuments = readOwnArray(copy, 'documents', 'scenario spec', budget);
  const seenDocLabels = new Set();
  const documents = rawDocuments.map((doc, index) => {
    const snapDoc = snapshotDocument(doc, index, budget);
    if (seenDocLabels.has(snapDoc.label)) {
      throw new Error(`duplicate document label "${snapDoc.label}"`);
    }
    seenDocLabels.add(snapDoc.label);
    return snapDoc;
  });
  defineOwnDataProperty(copy, 'documents', documents);

  const rawNodes = readOwnArray(copy, 'nodes', 'scenario spec', budget);
  const nodes = rawNodes.map((nodeId, index) => {
    if (typeof nodeId !== 'string' || nodeId.length === 0) {
      throw new TypeError(`invalid node id at index ${index}`);
    }
    return nodeId;
  });
  defineOwnDataProperty(copy, 'nodes', nodes);

  const rawRelations = readOwnArray(copy, 'relations', 'scenario spec', budget);
  const relations = rawRelations.map((relation, index) =>
    copyOwnRecord(relation, `scenario.relations[${index}]`, budget)
  );
  defineOwnDataProperty(copy, 'relations', relations);

  const rawBindings = readOwnArray(copy, 'bindings', 'scenario spec', budget);
  const bindings = rawBindings.map((binding, index) => {
    const snapBinding = snapshotBinding(binding, index, budget);
    if (!seenDocLabels.has(snapBinding.evidence)) {
      throw new Error(
        `unknown evidence label "${snapBinding.evidence}" in binding ${snapBinding.id}`
      );
    }
    return snapBinding;
  });
  defineOwnDataProperty(copy, 'bindings', bindings);

  for (const mapKey of ['frontierMap', 'requirements', 'floors']) {
    const mapRead = safeOwnRead(copy, mapKey, 'scenario spec');
    if (!mapRead.present || mapRead.value === undefined) continue;
    if (!isPlainRecord(mapRead.value)) {
      throw new TypeError(`expected plain object "${mapKey}" on scenario spec`);
    }
    defineOwnDataProperty(
      copy,
      mapKey,
      copyOwnRecord(mapRead.value, `scenario.${mapKey}`, budget)
    );
  }

  if (requireCases) {
    const rawCases = readOwnArray(copy, 'cases', 'scenario spec', budget);
    const seenCaseNames = new Set();
    const cases = rawCases.map((caseSpec, index) => {
      const snapCase = snapshotCaseSpec(caseSpec, index, budget);
      if (seenCaseNames.has(snapCase.name)) {
        throw new Error(
          `duplicate case name "${snapCase.name}" in scenario "${id}"`
        );
      }
      seenCaseNames.add(snapCase.name);
      return snapCase;
    });
    defineOwnDataProperty(copy, 'cases', cases);
  }

  return copy;
}

function materializeSnapshottedScenario(specSnapshot) {
  const image = createPilotImage(specSnapshot.documents);
  const projection = projectKnowledgeImage(image);
  const byLabel = new Map();
  for (const object of image.objects) {
    const label = object.meta.label;
    if (byLabel.has(label)) {
      throw new Error(`duplicate document label "${label}"`);
    }
    byLabel.set(label, object);
  }
  for (const document of specSnapshot.documents) {
    if (!byLabel.has(document.label)) {
      throw new Error(`missing object for ${document.label}`);
    }
  }

  const nodes = specSnapshot.nodes.map((id) => ({ id }));
  const relationBudget = createItemBudget();
  const relations = specSnapshot.relations.map((relation, index) =>
    copyOwnRecord(relation, `scenario.relations[${index}]`, relationBudget)
  );
  const bindings = specSnapshot.bindings.map((binding) => {
    const row = {
      id: binding.id,
      nodeId: binding.nodeId,
      evidenceId: lookupEvidenceId(
        byLabel,
        binding.evidence,
        `binding ${binding.id}`
      ),
      requirements: [...binding.requirements],
    };
    if (ownProp.call(binding, 'authority')) row.authority = binding.authority;
    if (binding.unauthorized === true) row.unauthorized = true;
    if (ownProp.call(binding, 'validFrom')) row.validFrom = binding.validFrom;
    if (ownProp.call(binding, 'validUntil')) {
      row.validUntil = binding.validUntil;
    }
    if (ownProp.call(binding, 'provenance')) {
      row.provenance = binding.provenance;
    }
    return row;
  });

  const graph = {
    version: 1,
    knowledgeRoot: projection.knowledgeRoot,
    provenance: { producer: 'hand', note: `kar-sidecar:${specSnapshot.id}` },
    nodes,
    relations,
    bindings,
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
  return { spec: specSnapshot, image, projection, byLabel, graph, sidecar };
}

export function materializeScenario(spec) {
  if (!isObjectRecord(spec)) {
    throw new TypeError('scenario spec must be an object');
  }
  const specSnapshot = snapshotScenarioSpec(spec, {
    requireQuery: false,
    requireCases: false,
  });
  return materializeSnapshottedScenario(specSnapshot);
}

export function selectedIds(built, selection) {
  const byLabel = safeOwnRead(built, 'byLabel', 'built').value;
  const labels = readOwnArray(selection, 'labels', 'selection');
  const kindRead = safeOwnRead(selection, 'kind', 'selection');
  const ids = labels.map((label) =>
    lookupEvidenceId(byLabel, label, 'selection')
  );
  const sorted = [...ids].sort(compareText);
  if (kindRead.present && kindRead.value === 'lex-min') {
    return sorted.length > 0 ? [sorted[0]] : [];
  }
  return sorted;
}

export function frontierIds(built, frontiers) {
  const byLabel = safeOwnRead(built, 'byLabel', 'built').value;
  const out = {};
  for (const key of FRONTIER_KEYS) {
    const labels = readOwnArray(frontiers, key, 'frontiers');
    out[key] = labels
      .map((label) => lookupEvidenceId(byLabel, label, `frontiers.${key}`))
      .sort(compareText);
  }
  return out;
}

export function runScenarioCase(built, caseSpec) {
  const spec = safeOwnRead(built, 'spec', 'built').value;
  const image = safeOwnRead(built, 'image', 'built').value;
  const sidecar = safeOwnRead(built, 'sidecar', 'built').value;
  if (
    !isObjectRecord(spec) ||
    !isObjectRecord(image) ||
    !isObjectRecord(sidecar)
  ) {
    throw new TypeError('invalid built scenario object');
  }
  const bytes = safeOwnRead(image, 'bytes', 'built.image').value;
  const query = readOwnString(spec, 'query', 'built.spec', true);
  const patch = safeOwnRead(caseSpec, 'patch', 'caseSpec').value;
  const plan = buildPlan(spec, patch);
  const envelope = runKar(bytes, sidecar, query, plan);
  return { plan, envelope };
}

export function normalizedCase(built, caseSpec, plan, envelope) {
  const spec = safeOwnRead(built, 'spec', 'built').value;
  const projection = safeOwnRead(built, 'projection', 'built').value;
  const image = safeOwnRead(built, 'image', 'built').value;
  const graph = safeOwnRead(built, 'graph', 'built').value;
  const kar = safeOwnRead(envelope, 'kar', 'envelope').value;
  if (
    !isObjectRecord(spec) ||
    !isObjectRecord(projection) ||
    !isObjectRecord(image) ||
    !isObjectRecord(kar)
  ) {
    throw new TypeError('invalid normalizedCase arguments');
  }
  return {
    name: readOwnString(caseSpec, 'name', 'caseSpec'),
    scenario: readOwnString(spec, 'id', 'built.spec'),
    image: safeOwnRead(projection, 'image', 'built.projection').value,
    graph,
    query: readOwnString(spec, 'query', 'built.spec', true),
    plan,
    stateRoot: safeOwnRead(image, 'stateRoot', 'built.image').value,
    status: safeOwnRead(kar, 'status', 'envelope.kar').value,
    evidenceIds: safeOwnRead(kar, 'evidenceIds', 'envelope.kar').value,
    choices: safeOwnRead(kar, 'choices', 'envelope.kar').value,
    frontiers: safeOwnRead(kar, 'frontiers', 'envelope.kar').value,
    witnesses: safeOwnRead(kar, 'witnesses', 'envelope.kar').value,
    decision: safeOwnRead(kar, 'decision', 'envelope.kar').value,
    roots: safeOwnRead(kar, 'roots', 'envelope.kar').value,
  };
}

export function writeFixtures(scenarios = SCENARIOS) {
  const budget = createItemBudget();
  const scenarioList = readDenseArray(scenarios, 'scenarios', budget);
  const normalizedDir = path.join(fixtureRoot, 'normalized');
  const seenScenarioIds = new Set();
  const seenNormalizedCases = new Set();
  const prepared = [];

  // Pass 1: snapshot and validate every scenario, document, relation, binding,
  // case name, and target path BEFORE touching the filesystem.
  for (const rawSpec of scenarioList) {
    const specSnapshot = snapshotScenarioSpec(rawSpec, {
      requireQuery: true,
      requireCases: true,
      budget,
    });
    const specId = assertSafeSegment(specSnapshot.id, 'scenario id');
    if (specId === 'normalized') {
      throw new Error('invalid scenario id: "normalized" is reserved');
    }
    if (seenScenarioIds.has(specId)) {
      throw new Error(`duplicate scenario id "${specId}"`);
    }
    seenScenarioIds.add(specId);
    const dir = resolveContainedPath(fixtureRoot, specId);
    const caseEntries = specSnapshot.cases.map((caseSnapshot) => {
      if (seenNormalizedCases.has(caseSnapshot.name)) {
        throw new Error(`duplicate case name "${caseSnapshot.name}"`);
      }
      seenNormalizedCases.add(caseSnapshot.name);
      return {
        caseSnapshot,
        normalizedPath: resolveContainedPath(
          normalizedDir,
          `${caseSnapshot.name}.json`
        ),
        planPath: resolveContainedPath(dir, `${caseSnapshot.name}.plan.json`),
      };
    });
    prepared.push({ specSnapshot, dir, caseEntries });
  }

  // Pass 2: materialize and write using ONLY the immutable plain snapshots.
  fs.mkdirSync(fixtureRoot, { recursive: true });
  fs.mkdirSync(normalizedDir, { recursive: true });
  const written = [];
  for (const { specSnapshot, dir, caseEntries } of prepared) {
    const built = materializeSnapshottedScenario(specSnapshot);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'knowledge.knolo'), built.image.bytes);
    fs.writeFileSync(
      path.join(dir, 'knowledge.kar.json'),
      `${JSON.stringify(built.sidecar, null, 2)}\n`
    );
    fs.writeFileSync(path.join(dir, 'query.txt'), `${specSnapshot.query}\n`);
    for (const { caseSnapshot, normalizedPath, planPath } of caseEntries) {
      const { plan, envelope } = runScenarioCase(built, caseSnapshot);
      const record = normalizedCase(built, caseSnapshot, plan, envelope);
      fs.writeFileSync(
        normalizedPath,
        `${JSON.stringify(record, null, 2)}\n`
      );
      fs.writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`);
      written.push({
        built,
        caseSpec: caseSnapshot,
        plan,
        envelope,
        record,
        canonical: canonicalize(envelope.kar),
      });
    }
  }
  return written;
}
