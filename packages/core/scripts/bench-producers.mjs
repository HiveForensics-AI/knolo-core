/**
 * Producer-quality benchmark. This is not a KAR algorithm experiment.
 * Reference labels are declared by the scenario generator.
 * The producer is scored after it runs.
 */
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import {
  createKarSession,
  evaluateKar,
} from '../dist/experimental/kar/index.js';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const encoder = new TextEncoder();
const DEFAULT_SCENARIOS = 100;
const MAX_SCENARIOS = 100_000;
const allowedOptions = new Set(['--scenarios', '--domains', '--output']);

const DOMAINS = {
  contracts: {
    producer: 'contracts-rules-v1',
    meta: { type: 'contract' },
    anchor: 'agreement',
    support: {
      text: 'The agreement may terminate after notice.\n',
      relation: ['agreement', 'permits', 'termination'],
      binding: ['termination', 'termination-right'],
    },
    opposition: {
      text: 'The agreement may not terminate during the annual term.\n',
      relation: ['agreement', 'prohibits', 'termination'],
      binding: ['termination', 'termination-barred'],
    },
    qualification: {
      text: 'The duty stands except when notice is late.\n',
      relation: ['agreement', 'qualifies', 'exception'],
      binding: ['exception', 'stated-exception'],
    },
    incomplete: 'The agreement is subject to the former limit.\n',
    dateLine: 'The agreement is effective 2026-01-01 until 2027-01-01.\n',
    plans: {
      both: 'showcase-review',
      opposition: 'balanced-review',
      qualification: 'qualification-review',
      support: 'support-only',
    },
    authorityRule: true,
  },
  policy: {
    producer: 'policy-rules-v1',
    meta: { type: 'policy' },
    support: {
      text: 'The control is required before launch.\n',
      relation: ['policy', 'requires', 'control'],
      binding: ['control', 'control-required'],
    },
    opposition: {
      text: 'The control is prohibited after review.\n',
      relation: ['policy', 'prohibits', 'control'],
      binding: ['control', 'control-prohibited'],
    },
    qualification: {
      text: 'An exception applies when the director approves.\n',
      relation: ['policy', 'qualifies', 'exception'],
      binding: ['exception', 'stated-exception'],
    },
    incomplete: 'The control is subject to the former limit.\n',
    dateLine: 'The policy is effective 2026-01-01 until 2027-01-01.\n',
    plans: {
      both: 'compliance-review',
      opposition: 'compliance-review',
      qualification: 'exception-review',
      support: 'current-policy',
    },
    authorityRule: true,
  },
  operations: {
    producer: 'operations-rules-v1',
    meta: { type: 'procedure' },
    support: {
      text: 'The operator must complete the step.\n',
      relation: ['procedure', 'requires', 'step'],
      binding: ['step', 'required-step'],
    },
    opposition: {
      text: 'The operator must not complete the step.\n',
      relation: ['procedure', 'prohibits', 'step'],
      binding: ['step', 'prohibited-state'],
    },
    qualification: {
      text: 'Continue unless authorized by the lead.\n',
      relation: ['procedure', 'qualifies', 'exception'],
      binding: ['exception', 'stated-exception'],
    },
    incomplete: 'The step is subject to the former limit.\n',
    dateLine: 'The procedure is effective 2026-01-01 until 2027-01-01.\n',
    plans: {
      both: 'procedure-review',
      opposition: 'procedure-review',
      qualification: 'exception-review',
      support: 'current-procedure',
    },
    authorityRule: true,
  },
  generic: {
    producer: 'generic-rules-v1',
    meta: { type: 'record' },
    support: {
      text: 'The record is related to the topic.\n',
      relation: ['record', 'related', 'topic'],
      binding: ['topic', 'related-link'],
    },
    opposition: null,
    qualification: null,
    incomplete: 'The room probably means lodging.\n',
    dateLine: '',
    plans: {
      both: 'related-review',
      opposition: 'related-review',
      qualification: 'related-review',
      support: 'related-review',
    },
    authorityRule: false,
  },
};

function normalizeZero(value) {
  return Object.is(value, -0) ? 0 : value;
}

function defineOwnDataProperty(target, key, value) {
  const descriptor = Object.create(null);
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = true;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

function validateSafeInt(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Object.is(value, -0) ||
    value < min ||
    value > max
  ) {
    const bounds =
      max < Number.MAX_SAFE_INTEGER ? `in [${min}, ${max}]` : `>= ${min}`;
    throw new RangeError(
      `Invalid ${label}: expected a safe integer ${bounds}.`
    );
  }
  return value;
}

function assertObject(value, label) {
  if (!value || typeof value !== 'object') {
    throw new TypeError(`${label} must be an object.`);
  }
  let isArr = false;
  try {
    isArr = Array.isArray(value);
    Object.getPrototypeOf(value);
  } catch {
    throw new TypeError(`${label} is not a readable object.`);
  }
  if (isArr) {
    throw new TypeError(`${label} must be an object, not an array.`);
  }
  return value;
}

function readProp(obj, key, label) {
  let hasOwn;
  try {
    hasOwn = Object.prototype.hasOwnProperty.call(obj, key);
  } catch {
    throw new TypeError(`${label}.${key} could not be read.`);
  }
  if (!hasOwn) {
    return undefined;
  }
  try {
    return obj[key];
  } catch {
    throw new TypeError(`${label}.${key} could not be read.`);
  }
}

const MAX_ARRAY_LENGTH = 0xffffffff;

function readStrictArray(value, label) {
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError(`${label} must be an array.`);
  }
  if (!isArr) {
    throw new TypeError(`${label} must be an array.`);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(`${label} length could not be read.`);
  }
  validateSafeInt(len, `${label}.length`, 0, MAX_ARRAY_LENGTH);
  const items = [];
  for (let i = 0; i < len; i += 1) {
    let hasOwn;
    try {
      hasOwn = Object.prototype.hasOwnProperty.call(value, i);
    } catch {
      throw new TypeError(`${label}[${i}] could not be read.`);
    }
    if (!hasOwn) {
      throw new RangeError(`${label} must not be sparse (missing index ${i}).`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(`${label}[${i}] could not be read.`);
    }
    let currentLen;
    try {
      currentLen = value.length;
    } catch {
      throw new TypeError(`${label} length could not be read.`);
    }
    if (currentLen !== len) {
      throw new RangeError(`${label} length changed during read.`);
    }
    items.push(item);
  }
  return items;
}

function readStringArray(value, label) {
  const items = readStrictArray(value, label);
  for (let i = 0; i < items.length; i += 1) {
    if (typeof items[i] !== 'string') {
      throw new TypeError(`${label}[${i}] must be a string.`);
    }
  }
  return items;
}

function readClauseSpec(clause, label) {
  assertObject(clause, label);
  const text = readProp(clause, 'text', label);
  if (typeof text !== 'string') {
    throw new TypeError(`${label}.text must be a string.`);
  }
  const relation = readStringArray(
    readProp(clause, 'relation', label),
    `${label}.relation`
  );
  if (relation.length !== 3) {
    throw new RangeError(`${label}.relation must be a 3-string tuple.`);
  }
  const binding = readStringArray(
    readProp(clause, 'binding', label),
    `${label}.binding`
  );
  if (binding.length !== 2) {
    throw new RangeError(`${label}.binding must be a 2-string tuple.`);
  }
  return { text, relation, binding };
}

export function scenario(spec, index) {
  assertObject(spec, 'spec');
  validateSafeInt(index, 'index', 0);
  const meta = assertObject(readProp(spec, 'meta', 'spec'), 'spec.meta');
  const supportSpec = readClauseSpec(
    readProp(spec, 'support', 'spec'),
    'spec.support'
  );
  const rawOpposition = readProp(spec, 'opposition', 'spec');
  const oppositionSpec =
    rawOpposition !== null && rawOpposition !== undefined
      ? readClauseSpec(rawOpposition, 'spec.opposition')
      : null;
  const rawQualification = readProp(spec, 'qualification', 'spec');
  const qualificationSpec =
    rawQualification !== null && rawQualification !== undefined
      ? readClauseSpec(rawQualification, 'spec.qualification')
      : null;
  const incompleteText = readProp(spec, 'incomplete', 'spec');
  if (typeof incompleteText !== 'string') {
    throw new TypeError('spec.incomplete must be a string.');
  }
  const dateLine = readProp(spec, 'dateLine', 'spec');
  if (typeof dateLine !== 'string') {
    throw new TypeError('spec.dateLine must be a string.');
  }
  const plans = assertObject(readProp(spec, 'plans', 'spec'), 'spec.plans');
  const planSupport = readProp(plans, 'support', 'spec.plans');
  if (typeof planSupport !== 'string') {
    throw new TypeError('spec.plans.support must be a string.');
  }
  const planOpposition = readProp(plans, 'opposition', 'spec.plans');
  if (oppositionSpec && typeof planOpposition !== 'string') {
    throw new TypeError('spec.plans.opposition must be a string.');
  }
  const planQualification = readProp(plans, 'qualification', 'spec.plans');
  if (qualificationSpec && typeof planQualification !== 'string') {
    throw new TypeError('spec.plans.qualification must be a string.');
  }
  const planBoth = readProp(plans, 'both', 'spec.plans');
  if (planBoth !== undefined && typeof planBoth !== 'string') {
    throw new TypeError('spec.plans.both must be a string.');
  }
  const authorityRule = readProp(spec, 'authorityRule', 'spec');

  const support = index % 13 !== 0;
  const opposition = Boolean(oppositionSpec) && index % 5 === 0;
  const qualification = Boolean(qualificationSpec) && index % 7 === 0;
  const incomplete = index % 11 === 0;
  const dates = dateLine.length > 0 && index % 4 === 0;
  const authority = authorityRule === true && index % 3 === 0;
  const documents = [];
  const relations = [];
  const bindings = [];
  const concepts = new Set();
  if (support) {
    documents.push({
      source: 'support.md',
      text: `${supportSpec.text}${dates ? dateLine : ''}The room probably means lodging.\n`,
      meta: { ...meta, ...(authority ? { authority: '80' } : {}) },
    });
    relations.push([...supportSpec.relation]);
    bindings.push({
      concept: supportSpec.binding[0],
      source: 'support.md',
      requirements: [supportSpec.binding[1]],
      ...(dates ? { validFrom: '2026-01-01', validUntil: '2027-01-01' } : {}),
      ...(authority ? { authority: 80 } : {}),
    });
    concepts.add(supportSpec.relation[0]);
    concepts.add(supportSpec.relation[2]);
  } else {
    documents.push({
      source: 'support.md',
      text: 'The room probably means lodging.\n',
      meta: { ...meta },
    });
    concepts.add(supportSpec.relation[0]);
  }
  if (opposition) {
    documents.push({
      source: 'oppose.md',
      text: oppositionSpec.text,
      meta: { ...meta },
    });
    relations.push([...oppositionSpec.relation]);
    bindings.push({
      concept: oppositionSpec.binding[0],
      source: 'oppose.md',
      requirements: [oppositionSpec.binding[1]],
    });
    concepts.add(oppositionSpec.relation[2]);
  }
  if (qualification) {
    documents.push({
      source: 'qualify.md',
      text: qualificationSpec.text,
      meta: { ...meta },
    });
    relations.push([...qualificationSpec.relation]);
    bindings.push({
      concept: qualificationSpec.binding[0],
      source: 'qualify.md',
      requirements: [qualificationSpec.binding[1]],
    });
    concepts.add(qualificationSpec.relation[2]);
  }
  if (incomplete) {
    documents.push({
      source: 'gap.md',
      text: incompleteText,
      meta: { ...meta },
    });
  }
  let template = planSupport;
  if (opposition && qualification && planBoth) template = planBoth;
  else if (opposition) template = planOpposition;
  else if (qualification) template = planQualification;
  if (!support) template = planSupport;
  return {
    documents,
    relations,
    bindings,
    concepts: [...concepts],
    template,
    dates,
    authority,
    support,
  };
}

export function ratio(hit, proposed, reference) {
  validateSafeInt(hit, 'hit', 0);
  validateSafeInt(proposed, 'proposed', 0);
  validateSafeInt(reference, 'reference', 0);
  if (hit > proposed || hit > reference) {
    throw new RangeError('hit cannot exceed proposed or reference.');
  }
  return {
    precision: proposed === 0 ? 1 : hit / proposed,
    recall: reference === 0 ? 1 : hit / reference,
    proposed,
    reference,
    hit,
  };
}

export function score(pairs) {
  assertObject(pairs, 'pairs');
  const proposedList = readStringArray(pairs.proposed, 'pairs.proposed');
  const referenceList = readStringArray(pairs.reference, 'pairs.reference');
  let hit = 0;
  const proposed = new Set(proposedList);
  const reference = new Set(referenceList);
  for (const item of proposed) if (reference.has(item)) hit += 1;
  return ratio(hit, proposed.size, reference.size);
}

export function relationKey(relation) {
  if (!relation || typeof relation !== 'object') {
    throw new TypeError('relation must be an object or 3-string tuple.');
  }
  let isArr = false;
  try {
    isArr = Array.isArray(relation);
  } catch {
    throw new TypeError('relation is not readable.');
  }
  let from;
  let type;
  let to;
  if (isArr) {
    const parts = readStringArray(relation, 'relation');
    if (parts.length !== 3) {
      throw new RangeError('relation tuple must have length 3.');
    }
    [from, type, to] = parts;
  } else {
    try {
      from = relation.from;
      type = relation.type;
      to = relation.to;
    } catch {
      throw new TypeError('relation properties could not be read.');
    }
    if (
      typeof from !== 'string' ||
      typeof type !== 'string' ||
      typeof to !== 'string'
    ) {
      throw new TypeError('relation from, type, and to must be strings.');
    }
  }
  return JSON.stringify([from, type, to]);
}

export function bindingKey(binding) {
  assertObject(binding, 'binding');
  let concept;
  let source;
  let requirementsRaw;
  let authority;
  let validFrom;
  let validUntil;
  try {
    concept = binding.concept;
    source = binding.source;
    requirementsRaw = binding.requirements;
    authority = binding.authority;
    validFrom = binding.validFrom;
    validUntil = binding.validUntil;
  } catch {
    throw new TypeError('binding properties could not be read.');
  }
  if (typeof concept !== 'string' || typeof source !== 'string') {
    throw new TypeError('binding.concept and binding.source must be strings.');
  }
  const requirements = readStringArray(requirementsRaw, 'binding.requirements');
  if (
    authority !== undefined &&
    (typeof authority !== 'number' || !Number.isFinite(authority))
  ) {
    throw new RangeError('binding.authority must be a finite number.');
  }
  if (validFrom !== undefined && typeof validFrom !== 'string') {
    throw new TypeError('binding.validFrom must be a string.');
  }
  if (validUntil !== undefined && typeof validUntil !== 'string') {
    throw new TypeError('binding.validUntil must be a string.');
  }
  return JSON.stringify([
    concept,
    source,
    [...requirements].sort(),
    authority ?? null,
    validFrom ?? null,
    validUntil ?? null,
  ]);
}

function evaluate(pack, image, source, template) {
  const plan = authoring.instantiatePlanTemplate(pack, template);
  const compiled = authoring.compileCegSource({ source, image: image.bytes });
  if (!plan.ok || !compiled.ok) return null;
  const session = createKarSession({
    image: image.bytes,
    graph: compiled.sidecar,
  });
  return evaluateKar(session, {
    proposition: 'producer benchmark',
    plan: plan.plan,
  });
}

function measure(id, spec, scenarios) {
  validateSafeInt(scenarios, 'scenarios', 1, MAX_SCENARIOS);
  const loaded = loadDomainDirectory(authoring, path.join(repo, 'domains', id));
  if (!loaded.ok) throw new Error(`domain ${id} failed to load`);
  const totals = {
    concepts: empty(),
    relations: empty(),
    bindings: empty(),
    groundingHits: 0,
    groundingProposed: 0,
    temporalHits: 0,
    temporalCases: 0,
    authorityHits: 0,
    authorityCases: 0,
    status: 0,
    frontiers: 0,
    selected: 0,
    abstention: 0,
    cases: 0,
    contradictionsKept: 0,
    contradictionCases: 0,
  };
  for (let index = 0; index < scenarios; index += 1) {
    const expected = scenario(spec, index);
    const image = createKnowledgeImageV5({
      actor: `ceg-bench-${id}`,
      sequence: 1,
      objects: expected.documents.map((document) => ({
        kind: 'chunk',
        bytes: encoder.encode(document.text),
        meta: { source: document.source, ...document.meta },
      })),
    });
    const bySource = new Map(
      image.objects.map((object) => [object.meta.source, object.id])
    );
    const ran = authoring.runRuleProducer({
      pack: loaded.pack,
      image: image.bytes,
    });
    if (!ran.ok) throw new Error(`${id} scenario ${index} failed`);
    const proposedConcepts = Object.keys(ran.run.fragment.concepts);
    add(
      totals.concepts,
      score({ proposed: proposedConcepts, reference: expected.concepts })
    );
    add(
      totals.relations,
      score({
        proposed: ran.run.fragment.relations.map((relation) =>
          relationKey(relation)
        ),
        reference: expected.relations.map(relationKey),
      })
    );
    const proposedBindings = ran.run.fragment.bindings.map((binding) =>
      bindingKey({
        ...binding,
        source:
          [...bySource.entries()].find(
            ([, objectId]) => objectId === binding.evidence
          )?.[0] ?? binding.evidence,
      })
    );
    add(
      totals.bindings,
      score({
        proposed: proposedBindings,
        reference: expected.bindings.map(bindingKey),
      })
    );
    for (const binding of ran.run.fragment.bindings) {
      totals.groundingProposed += 1;
      const object = image.objects.find((item) => item.id === binding.evidence);
      if (object) totals.groundingHits += 1;
    }
    totals.temporalCases += 1;
    const temporalOk = ran.run.fragment.bindings.every((binding) => {
      const source = [...bySource.entries()].find(
        ([, objectId]) => objectId === binding.evidence
      )?.[0];
      const dated =
        expected.dates && source === 'support.md' && expected.support;
      if (!dated) {
        return (
          binding.validFrom === undefined && binding.validUntil === undefined
        );
      }
      return (
        binding.validFrom === '2026-01-01' &&
        binding.validUntil === '2027-01-01'
      );
    });
    if (temporalOk) totals.temporalHits += 1;
    totals.authorityCases += 1;
    const authorityOk = ran.run.fragment.bindings.every((binding) => {
      const source = [...bySource.entries()].find(
        ([, objectId]) => objectId === binding.evidence
      )?.[0];
      if (expected.authority && source === 'support.md' && expected.support) {
        return binding.authority === 80;
      }
      return binding.authority === undefined;
    });
    if (authorityOk) totals.authorityHits += 1;
    if (
      expected.relations.some(
        (relation) => relation[1] === 'permits' || relation[1] === 'requires'
      ) &&
      expected.relations.some((relation) => relation[1] === 'prohibits')
    ) {
      totals.contradictionCases += 1;
      const types = new Set(
        ran.run.fragment.relations.map((relation) => relation.type)
      );
      if (
        (types.has('permits') || types.has('requires')) &&
        types.has('prohibits')
      ) {
        totals.contradictionsKept += 1;
      }
    }
    const referenceSource = referenceOf(expected, bySource);
    const referenceResult = evaluate(
      loaded.pack,
      image,
      referenceSource,
      expected.template
    );
    const producedResult = evaluate(
      loaded.pack,
      image,
      ran.run.fragment,
      expected.template
    );
    totals.cases += 1;
    if (referenceResult && producedResult) {
      if (referenceResult.status === producedResult.status) totals.status += 1;
      if (
        JSON.stringify(referenceResult.frontiers) ===
        JSON.stringify(producedResult.frontiers)
      ) {
        totals.frontiers += 1;
      }
      const referenceSelected = referenceResult.selectedEvidence
        .map((item) => item.id)
        .sort()
        .join(',');
      const producedSelected = producedResult.selectedEvidence
        .map((item) => item.id)
        .sort()
        .join(',');
      if (referenceSelected === producedSelected) totals.selected += 1;
      if (
        abstains(referenceResult.status) === abstains(producedResult.status)
      ) {
        totals.abstention += 1;
      }
    }
  }
  return {
    producer: spec.producer,
    domain: id,
    scenarios,
    concept: finish(totals.concepts, scenarios),
    relation: finish(totals.relations, scenarios),
    binding: finish(totals.bindings, scenarios),
    evidenceGroundingPrecision:
      totals.groundingProposed === 0
        ? 1
        : totals.groundingHits / totals.groundingProposed,
    temporalAccuracy:
      totals.temporalCases === 0
        ? 1
        : totals.temporalHits / totals.temporalCases,
    authorityAccuracy:
      totals.authorityCases === 0
        ? 1
        : totals.authorityHits / totals.authorityCases,
    contradictionsKept:
      totals.contradictionCases === 0
        ? 1
        : totals.contradictionsKept / totals.contradictionCases,
    kar: {
      statusAgreement: totals.cases === 0 ? 1 : totals.status / totals.cases,
      frontierAgreement:
        totals.cases === 0 ? 1 : totals.frontiers / totals.cases,
      selectedEvidenceAgreement:
        totals.cases === 0 ? 1 : totals.selected / totals.cases,
      abstentionAgreement:
        totals.cases === 0 ? 1 : totals.abstention / totals.cases,
    },
  };
}

export function referenceOf(expected, bySource) {
  assertObject(expected, 'expected');
  if (!(bySource instanceof Map)) {
    throw new TypeError('bySource must be a Map.');
  }
  const conceptList = readStringArray(expected.concepts, 'expected.concepts');
  const relationList = readStrictArray(
    expected.relations,
    'expected.relations'
  );
  const bindingList = readStrictArray(expected.bindings, 'expected.bindings');

  const concepts = Object.create(null);
  for (const name of conceptList) {
    defineOwnDataProperty(concepts, name, Object.create(null));
  }
  const evidence = Object.create(null);
  for (const [, objectId] of bySource) {
    if (typeof objectId !== 'string') {
      throw new TypeError('bySource values must be strings.');
    }
    const entry = Object.create(null);
    defineOwnDataProperty(entry, 'objectId', objectId);
    defineOwnDataProperty(evidence, objectId, entry);
  }
  const relations = relationList.map((rel, i) => {
    const tuple = readStringArray(rel, `expected.relations[${i}]`);
    if (tuple.length !== 3) {
      throw new RangeError(
        `expected.relations[${i}] must be a 3-string tuple.`
      );
    }
    return { from: tuple[0], type: tuple[1], to: tuple[2] };
  });
  const requirementSet = new Set();
  const bindings = bindingList.map((binding, i) => {
    const label = `expected.bindings[${i}]`;
    assertObject(binding, label);
    const concept = readProp(binding, 'concept', label);
    const source = readProp(binding, 'source', label);
    const requirementsRaw = readProp(binding, 'requirements', label);
    const authority = readProp(binding, 'authority', label);
    const validFrom = readProp(binding, 'validFrom', label);
    const validUntil = readProp(binding, 'validUntil', label);
    if (typeof concept !== 'string' || typeof source !== 'string') {
      throw new TypeError(
        `${label}.concept and ${label}.source must be strings.`
      );
    }
    const reqs = readStringArray(requirementsRaw, `${label}.requirements`);
    if (
      authority !== undefined &&
      (typeof authority !== 'number' || !Number.isFinite(authority))
    ) {
      throw new RangeError(`${label}.authority must be a finite number.`);
    }
    if (validFrom !== undefined && typeof validFrom !== 'string') {
      throw new TypeError(`${label}.validFrom must be a string.`);
    }
    if (validUntil !== undefined && typeof validUntil !== 'string') {
      throw new TypeError(`${label}.validUntil must be a string.`);
    }
    for (const req of reqs) {
      requirementSet.add(req);
    }
    return {
      concept,
      evidence: bySource.get(source),
      requirements: reqs,
      ...(authority !== undefined ? { authority } : {}),
      ...(validFrom ? { validFrom } : {}),
      ...(validUntil ? { validUntil } : {}),
    };
  });
  const requirements = [...requirementSet];
  return {
    format: 'ceg-source-1',
    concepts,
    evidence,
    relations,
    bindings,
    requirements,
  };
}

function abstains(status) {
  return (
    status !== 'SATISFIED' && status !== 'UNSATISFIED_EVIDENCE_REQUIREMENTS'
  );
}

function empty() {
  return { precision: 0, recall: 0, proposed: 0, reference: 0, hit: 0 };
}

function add(total, item) {
  total.precision += item.precision;
  total.recall += item.recall;
  total.proposed += item.proposed;
  total.reference += item.reference;
  total.hit += item.hit;
}

export function round(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError('round expects a finite number.');
  }
  if (Math.abs(value) >= 1e15) {
    return normalizeZero(value);
  }
  return normalizeZero(Math.round(value * 10000) / 10000);
}

export function finish(total, scenarios = DEFAULT_SCENARIOS) {
  assertObject(total, 'total');
  validateSafeInt(scenarios, 'scenarios', 1, MAX_SCENARIOS);
  const precision = readProp(total, 'precision', 'total');
  const recall = readProp(total, 'recall', 'total');
  const proposed = readProp(total, 'proposed', 'total');
  const reference = readProp(total, 'reference', 'total');
  const hit = readProp(total, 'hit', 'total');
  if (
    typeof precision !== 'number' ||
    !Number.isFinite(precision) ||
    Object.is(precision, -0) ||
    precision < 0 ||
    precision > scenarios
  ) {
    throw new RangeError(
      'total.precision must be a finite number in [0, scenarios].'
    );
  }
  if (
    typeof recall !== 'number' ||
    !Number.isFinite(recall) ||
    Object.is(recall, -0) ||
    recall < 0 ||
    recall > scenarios
  ) {
    throw new RangeError(
      'total.recall must be a finite number in [0, scenarios].'
    );
  }
  validateSafeInt(proposed, 'total.proposed', 0);
  validateSafeInt(reference, 'total.reference', 0);
  validateSafeInt(hit, 'total.hit', 0);
  if (hit > proposed || hit > reference) {
    throw new RangeError(
      'total.hit cannot exceed total.proposed or total.reference.'
    );
  }
  return {
    precision: round(precision / scenarios),
    recall: round(recall / scenarios),
    microPrecision: round(proposed === 0 ? 1 : hit / proposed),
    microRecall: round(reference === 0 ? 1 : hit / reference),
    proposed,
    reference,
  };
}

function ontologyBench(scenarios) {
  validateSafeInt(scenarios, 'scenarios', 1, MAX_SCENARIOS);
  let grounded = 0;
  let relations = 0;
  for (let index = 0; index < scenarios; index += 1) {
    const objectId = `sha256-${index.toString(16).padStart(64, '0')}`;
    const ontology = {
      nodes: [
        { id: 'policy', label: 'Policy' },
        { id: 'control', label: 'Control' },
      ],
      edges: [{ from: 'policy', type: 'requires', to: 'control' }],
      docs: [{ alias: 'policy', objectId }],
    };
    const mapping = {
      format: 'ceg-ontology-map-1',
      concepts: { path: 'nodes', name: 'id', label: 'label' },
      relations: { path: 'edges', from: 'from', type: 'type', to: 'to' },
      evidence: { path: 'docs', alias: 'alias', objectId: 'objectId' },
    };
    const ran = authoring.runOntologyProducer({
      ontology,
      mapping,
      auto: true,
    });
    if (!ran.ok) continue;
    relations += ran.run.fragment.relations.length === 1 ? 1 : 0;
    if (ran.run.fragment.evidence.policy?.objectId === objectId) grounded += 1;
  }
  return {
    producer: 'ontology-producer',
    scenarios,
    relationRecall: round(relations / scenarios),
    evidenceGroundingPrecision: round(grounded / scenarios),
  };
}

function parseIntToken(raw, label, min, max = Number.MAX_SAFE_INTEGER) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new RangeError(`Invalid ${label} value.`);
  }
  return validateSafeInt(Number(raw), label, min, max);
}

function validateOutputPath(value) {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.includes('\0') ||
    value.trim().startsWith('-')
  ) {
    throw new RangeError('Invalid --output value.');
  }
  return path.resolve(value);
}

export function parseBenchProducersArgs(argv) {
  const args = readStringArray(argv, 'argv');
  const seen = new Set();
  let scenarios = DEFAULT_SCENARIOS;
  let domains = Object.keys(DOMAINS);
  let output = path.join(repo, 'docs/kar/producer-benchmarks.json');

  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i];
    if (!allowedOptions.has(flag)) {
      throw new RangeError(`Unknown option: ${flag}`);
    }
    if (seen.has(flag)) {
      throw new RangeError(`Duplicate option: ${flag}`);
    }
    seen.add(flag);
    if (i + 1 >= args.length) {
      throw new RangeError(`Missing value for ${flag}`);
    }
    const val = args[i + 1];
    i += 1;
    if (flag === '--scenarios') {
      scenarios = parseIntToken(val, '--scenarios', 1, MAX_SCENARIOS);
    } else if (flag === '--domains') {
      const parts = val.split(',');
      const selected = [];
      const seenDomains = new Set();
      for (const name of parts) {
        if (
          !Object.prototype.hasOwnProperty.call(DOMAINS, name) ||
          seenDomains.has(name)
        ) {
          throw new RangeError(`Invalid --domains value: ${name}`);
        }
        seenDomains.add(name);
        selected.push(name);
      }
      domains = selected;
    } else if (flag === '--output') {
      output = validateOutputPath(val);
    }
  }

  return { scenarios, domains, output };
}

export function runProducersBenchmark(options = {}) {
  assertObject(options, 'options');
  const rawScenarios = readProp(options, 'scenarios', 'options');
  const scenarios =
    rawScenarios !== undefined
      ? validateSafeInt(rawScenarios, 'scenarios', 1, MAX_SCENARIOS)
      : DEFAULT_SCENARIOS;
  const rawDomains = readProp(options, 'domains', 'options');
  const domainNames =
    rawDomains !== undefined
      ? readStringArray(rawDomains, 'domains')
      : Object.keys(DOMAINS);
  if (domainNames.length === 0) {
    throw new RangeError('domains must be non-empty.');
  }
  const seenDomains = new Set();
  for (const name of domainNames) {
    if (!Object.prototype.hasOwnProperty.call(DOMAINS, name)) {
      throw new RangeError(`Unknown domain: ${name}`);
    }
    if (seenDomains.has(name)) {
      throw new RangeError(`Duplicate domain: ${name}`);
    }
    seenDomains.add(name);
  }
  const rawOutput = readProp(options, 'output', 'options');
  const output =
    rawOutput !== undefined
      ? validateOutputPath(rawOutput)
      : path.join(repo, 'docs/kar/producer-benchmarks.json');
  const rawSilent = readProp(options, 'silent', 'options');
  if (rawSilent !== undefined && typeof rawSilent !== 'boolean') {
    throw new TypeError('options.silent must be a boolean.');
  }
  const silent = rawSilent === true;

  const rows = domainNames.map((id) => measure(id, DOMAINS[id], scenarios));
  rows.push(ontologyBench(scenarios));
  rows.push({
    producer: 'model-producer',
    classification: 'MODEL_PRODUCER_EXPERIMENTAL_ONLY',
    measured: false,
    autoAcceptModelOutput: false,
    note: 'No live local model was scored. Malformed and ungrounded JSON is rejected by the core validator. Model output stays PROPOSED.',
  });
  const report = {
    benchmark: 'ceg-producer-quality',
    scenariosPerDomain: scenarios,
    producers: rows,
  };
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  if (!silent) {
    for (const row of rows) {
      if (row.kar) {
        console.log(
          `${row.producer} grounding ${row.evidenceGroundingPrecision} relationP ${row.relation.microPrecision} relationR ${row.relation.microRecall} status ${row.kar.statusAgreement}`
        );
      } else {
        console.log(
          `${row.producer} ${row.classification ?? row.evidenceGroundingPrecision}`
        );
      }
    }
  }
  return report;
}

function canonicalizePath(filePath) {
  const resolved = path.resolve(filePath);
  try {
    const realpath = realpathSync.native ?? realpathSync;
    return realpath(resolved);
  } catch {
    return resolved;
  }
}

function isMainModule() {
  try {
    if (typeof process.argv[1] !== 'string' || process.argv[1].length === 0) {
      return false;
    }
    const entry = canonicalizePath(process.argv[1]);
    const self = canonicalizePath(fileURLToPath(import.meta.url));
    if (process.platform === 'win32') {
      return entry.toLowerCase() === self.toLowerCase();
    }
    return entry === self;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const parsed = parseBenchProducersArgs(process.argv.slice(2));
  runProducersBenchmark(parsed);
}
