import { createKnowledgeImageV5 } from '../../../knowledge_image_v5.js';
import { createKarSession, evaluateKar } from '../session.js';
import { compileCegSource } from './compile.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import {
  compareText,
  domainPackRoot,
  instantiatePlanTemplate,
  type DomainPackV1,
} from './domain.js';
import { openEvidenceCatalog } from './catalog.js';
import { runRuleProducer } from './rules.js';

export type DomainFixture = {
  id: string;
  documents: Array<{
    source: string;
    text: string;
    meta?: Record<string, string>;
  }>;
  expect?: {
    concepts?: string[];
    relations?: Array<{ from: string; type: string; to: string }>;
    bindings?: Array<{
      concept: string;
      source: string;
      requirements: string[];
      authority?: number;
      validFrom?: string;
      validUntil?: string;
    }>;
    diagnosticCodes?: string[];
    kar?: { template: string; proposition: string; status: string };
  };
};

export type DomainTestReport = {
  ok: boolean;
  domainPackRoot: string;
  rules: number;
  matchedRules: string[];
  unmatchedRules: string[];
  proposalCount: number;
  diagnosticCount: number;
  fixtures: Array<{ id: string; ok: boolean; message: string }>;
};

const encoder = new TextEncoder();

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function readDenseArray(value: unknown, label: string): unknown[] {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError(`${label} must be a dense array.`);
  }
  const arr = value as unknown[];
  const len = arr.length;
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError(`${label} length is invalid.`);
  }
  if (Object.keys(arr).length < len) {
    throw new TypeError(`${label} must not be sparse.`);
  }
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
      throw new TypeError(`${label} must not be sparse.`);
    }
    out.push(arr[i]);
    if (arr.length !== len) {
      throw new TypeError(`${label} length mutated during traversal.`);
    }
  }
  return out;
}

function readStringArray(value: unknown, label: string): string[] {
  const items = readDenseArray(value, label);
  const out: string[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (typeof item !== 'string') {
      throw new TypeError(`${label}[${i}] must be a string.`);
    }
    out.push(item);
  }
  return out;
}

function stringArraysEqual(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function snapshotMeta(rawMeta: unknown, label: string): Record<string, string> {
  if (rawMeta === undefined) return {};
  if (!isPlainRecord(rawMeta)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
  const out: Record<string, string> = {};
  for (const key of Object.keys(rawMeta)) {
    const val = readOwnField(rawMeta, key);
    if (typeof val !== 'string') {
      throw new TypeError(`${label}.${key} must be a string.`);
    }
    Object.defineProperty(out, key, {
      value: val,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function snapshotFixture(raw: unknown, index: number): DomainFixture {
  const path = `fixtures[${index}]`;
  if (!isPlainRecord(raw)) {
    throw new TypeError(`${path} must be a plain object.`);
  }
  const id = readOwnField(raw, 'id');
  if (typeof id !== 'string' || id.length === 0) {
    throw new TypeError(`${path}.id must be a non-empty string.`);
  }
  const rawDocs = readDenseArray(
    readOwnField(raw, 'documents'),
    `${path}.documents`
  );
  const documents = rawDocs.map((doc, docIndex) => {
    const docPath = `${path}.documents[${docIndex}]`;
    if (!isPlainRecord(doc)) {
      throw new TypeError(`${docPath} must be a plain object.`);
    }
    const source = readOwnField(doc, 'source');
    const text = readOwnField(doc, 'text');
    if (typeof source !== 'string' || typeof text !== 'string') {
      throw new TypeError(`${docPath}.source and text must be strings.`);
    }
    const meta = snapshotMeta(readOwnField(doc, 'meta'), `${docPath}.meta`);
    return { source, text, meta };
  });

  const rawExpect = readOwnField(raw, 'expect');
  let expect: DomainFixture['expect'];
  if (rawExpect !== undefined) {
    if (!isPlainRecord(rawExpect)) {
      throw new TypeError(`${path}.expect must be a plain object.`);
    }
    expect = {};
    const concepts = readOwnField(rawExpect, 'concepts');
    if (concepts !== undefined) {
      expect.concepts = readStringArray(concepts, `${path}.expect.concepts`);
    }
    const relations = readOwnField(rawExpect, 'relations');
    if (relations !== undefined) {
      expect.relations = readDenseArray(
        relations,
        `${path}.expect.relations`
      ).map((rel, relIndex) => {
        const relPath = `${path}.expect.relations[${relIndex}]`;
        if (!isPlainRecord(rel))
          throw new TypeError(`${relPath} must be a plain object.`);
        const from = readOwnField(rel, 'from');
        const type = readOwnField(rel, 'type');
        const to = readOwnField(rel, 'to');
        if (
          typeof from !== 'string' ||
          typeof type !== 'string' ||
          typeof to !== 'string'
        ) {
          throw new TypeError(`${relPath} fields must be strings.`);
        }
        return { from, type, to };
      });
    }
    const bindings = readOwnField(rawExpect, 'bindings');
    if (bindings !== undefined) {
      expect.bindings = readDenseArray(bindings, `${path}.expect.bindings`).map(
        (b, bIndex) => {
          const bPath = `${path}.expect.bindings[${bIndex}]`;
          if (!isPlainRecord(b))
            throw new TypeError(`${bPath} must be a plain object.`);
          const concept = readOwnField(b, 'concept');
          const source = readOwnField(b, 'source');
          const requirements = readStringArray(
            readOwnField(b, 'requirements'),
            `${bPath}.requirements`
          );
          if (typeof concept !== 'string' || typeof source !== 'string') {
            throw new TypeError(`${bPath} concept and source must be strings.`);
          }
          const authority = readOwnField(b, 'authority');
          if (
            authority !== undefined &&
            (typeof authority !== 'number' ||
              !Number.isSafeInteger(authority) ||
              Object.is(authority, -0))
          ) {
            throw new TypeError(`${bPath}.authority must be a safe integer.`);
          }
          const validFrom = readOwnField(b, 'validFrom');
          if (validFrom !== undefined && typeof validFrom !== 'string') {
            throw new TypeError(`${bPath}.validFrom must be a string.`);
          }
          const validUntil = readOwnField(b, 'validUntil');
          if (validUntil !== undefined && typeof validUntil !== 'string') {
            throw new TypeError(`${bPath}.validUntil must be a string.`);
          }
          return {
            concept,
            source,
            requirements,
            ...(authority !== undefined ? { authority } : {}),
            ...(validFrom !== undefined ? { validFrom } : {}),
            ...(validUntil !== undefined ? { validUntil } : {}),
          };
        }
      );
    }
    const diagnosticCodes = readOwnField(rawExpect, 'diagnosticCodes');
    if (diagnosticCodes !== undefined) {
      expect.diagnosticCodes = readStringArray(
        diagnosticCodes,
        `${path}.expect.diagnosticCodes`
      );
    }
    const kar = readOwnField(rawExpect, 'kar');
    if (kar !== undefined) {
      if (!isPlainRecord(kar))
        throw new TypeError(`${path}.expect.kar must be a plain object.`);
      const template = readOwnField(kar, 'template');
      const proposition = readOwnField(kar, 'proposition');
      const status = readOwnField(kar, 'status');
      if (
        typeof template !== 'string' ||
        typeof proposition !== 'string' ||
        typeof status !== 'string'
      ) {
        throw new TypeError(`${path}.expect.kar fields must be strings.`);
      }
      expect.kar = { template, proposition, status };
    }
  }
  return { id, documents, ...(expect !== undefined ? { expect } : {}) };
}

export function testDomainFixtures(
  pack: DomainPackV1,
  fixtures: readonly DomainFixture[]
): DomainTestReport {
  if (!isPlainRecord(pack)) {
    throw new TypeError('Domain pack must be a plain object.');
  }
  const packId = readOwnField(pack as unknown as Record<string, unknown>, 'id');
  const rawRules = readDenseArray(
    readOwnField(pack as unknown as Record<string, unknown>, 'rules'),
    'pack.rules'
  );
  if (typeof packId !== 'string' || packId.length === 0) {
    throw new TypeError('Domain pack id must be a non-empty string.');
  }
  const ruleIds = rawRules.map((rule, i) => {
    if (!isPlainRecord(rule))
      throw new TypeError(`pack.rules[${i}] must be a plain object.`);
    const rid = readOwnField(rule, 'id');
    if (typeof rid !== 'string')
      throw new TypeError(`pack.rules[${i}].id must be a string.`);
    return rid;
  });
  const snappedFixtures = readDenseArray(fixtures, 'fixtures').map(
    (fixture, index) => snapshotFixture(fixture, index)
  );
  const matched = new Set<string>();
  let proposalCount = 0;
  let diagnosticCount = 0;
  const results: DomainTestReport['fixtures'] = [];
  for (const fixture of snappedFixtures) {
    const image = createKnowledgeImageV5({
      actor: `ceg-domain-${packId}`,
      sequence: 1,
      objects: [...fixture.documents]
        .sort((left, right) => compareText(left.source, right.source))
        .map((document) => ({
          kind: 'chunk' as const,
          bytes: encoder.encode(document.text),
          meta: { ...(document.meta ?? {}), source: document.source },
        })),
    });
    const ran = runRuleProducer({ pack, image: image.bytes });
    if (!ran.ok) {
      results.push({
        id: fixture.id,
        ok: false,
        message: ran.diagnostics.map((item) => item.code).join(','),
      });
      continue;
    }
    proposalCount += ran.run.proposals.length;
    diagnosticCount += ran.run.diagnostics.length;
    for (const observation of ran.run.observations) {
      if (observation.ruleId) matched.add(observation.ruleId);
    }
    const problems = checkFixture(pack, fixture, ran.run, image.bytes);
    results.push({
      id: fixture.id,
      ok: problems.length === 0,
      message: problems.join('; ') || 'pass',
    });
  }
  const unmatchedRules = ruleIds
    .filter((id) => !matched.has(id))
    .sort(compareText);
  return {
    ok: results.every((result) => result.ok),
    domainPackRoot: domainPackRoot(pack),
    rules: ruleIds.length,
    matchedRules: [...matched].sort(compareText),
    unmatchedRules,
    proposalCount,
    diagnosticCount,
    fixtures: results,
  };
}

export function renderDomainTest(report: DomainTestReport): string {
  if (!isPlainRecord(report)) {
    throw new TypeError('Domain test report must be a plain object.');
  }
  const rec = report as unknown as Record<string, unknown>;
  const ok = readOwnField(rec, 'ok');
  const root = readOwnField(rec, 'domainPackRoot');
  const rules = readOwnField(rec, 'rules');
  const matchedRules = readStringArray(
    readOwnField(rec, 'matchedRules'),
    'report.matchedRules'
  );
  const unmatchedRules = readStringArray(
    readOwnField(rec, 'unmatchedRules'),
    'report.unmatchedRules'
  );
  const proposalCount = readOwnField(rec, 'proposalCount');
  const diagnosticCount = readOwnField(rec, 'diagnosticCount');
  const fixtures = readDenseArray(
    readOwnField(rec, 'fixtures'),
    'report.fixtures'
  );
  if (
    typeof ok !== 'boolean' ||
    typeof root !== 'string' ||
    typeof rules !== 'number' ||
    typeof proposalCount !== 'number' ||
    typeof diagnosticCount !== 'number'
  ) {
    throw new TypeError('Domain test report fields are invalid.');
  }
  const lines = [
    ok ? 'CEG DOMAIN PASS' : 'CEG DOMAIN FAIL',
    `root             ${root}`,
    `rules            ${rules}`,
    `rules matched    ${matchedRules.length}`,
    `rules unmatched  ${unmatchedRules.join(', ') || '(none)'}`,
    `proposals        ${proposalCount}`,
    `diagnostics      ${diagnosticCount}`,
  ];
  for (let i = 0; i < fixtures.length; i += 1) {
    const fixture = fixtures[i];
    if (!isPlainRecord(fixture)) {
      throw new TypeError(`report.fixtures[${i}] must be a plain object.`);
    }
    const fOk = readOwnField(fixture, 'ok');
    const fId = readOwnField(fixture, 'id');
    const fMsg = readOwnField(fixture, 'message');
    if (
      typeof fOk !== 'boolean' ||
      typeof fId !== 'string' ||
      typeof fMsg !== 'string'
    ) {
      throw new TypeError(`report.fixtures[${i}] fields are invalid.`);
    }
    lines.push(`${fOk ? 'pass' : 'fail'}  ${fId}  ${fMsg}`);
  }
  return lines.join('\n');
}

function checkFixture(
  pack: DomainPackV1,
  fixture: DomainFixture,
  run: {
    fragment: {
      concepts: Record<string, unknown>;
      relations: Array<{ from: string; type: string; to: string }>;
      bindings: Array<{
        concept: string;
        evidence: string;
        requirements: string[];
        authority?: number;
        validFrom?: string;
        validUntil?: string;
      }>;
    };
    diagnostics: CegDiagnostic[];
  },
  image: Uint8Array
): string[] {
  const expect = fixture.expect ?? {};
  const problems: string[] = [];
  if (expect.concepts) {
    const actualList = Object.keys(run.fragment.concepts).sort(compareText);
    const wantedList = [...expect.concepts].sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`concepts ${actualList.join(',')}`);
    }
  }
  if (expect.relations) {
    const actualList = run.fragment.relations
      .map(relationKey)
      .sort(compareText);
    const wantedList = expect.relations.map(relationKey).sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`relations ${actualList.join('|')}`);
    }
  }
  if (expect.bindings) {
    const catalog = openEvidenceCatalog(image);
    if (!catalog.ok) return [...problems, 'catalog'];
    const bySource = new Map<string, string>();
    const ambiguousSources = new Set<string>();
    for (const object of catalog.catalog.objects) {
      if (!object.source) continue;
      if (bySource.has(object.source)) ambiguousSources.add(object.source);
      else bySource.set(object.source, object.id);
    }
    let bindingSourceProblem = false;
    for (const binding of expect.bindings) {
      if (ambiguousSources.has(binding.source)) {
        problems.push(`ambiguous binding source ${binding.source}`);
        bindingSourceProblem = true;
      } else if (!bySource.has(binding.source)) {
        problems.push(`unknown binding source ${binding.source}`);
        bindingSourceProblem = true;
      }
    }
    if (!bindingSourceProblem) {
      const actualList = run.fragment.bindings
        .map((binding) => bindingKey(binding, binding.evidence))
        .sort(compareText);
      const wantedList = expect.bindings
        .map((binding) =>
          bindingKey(
            {
              concept: binding.concept,
              requirements: binding.requirements,
              authority: binding.authority,
              validFrom: binding.validFrom,
              validUntil: binding.validUntil,
            },
            bySource.get(binding.source) ?? ''
          )
        )
        .sort(compareText);
      if (!stringArraysEqual(actualList, wantedList)) {
        problems.push(`bindings ${actualList.join('|')}`);
      }
    }
  }
  if (expect.diagnosticCodes) {
    const actualList = run.diagnostics
      .map((item) => item.code)
      .sort(compareText);
    const wantedList = [...expect.diagnosticCodes].sort(compareText);
    if (!stringArraysEqual(actualList, wantedList)) {
      problems.push(`diagnostics ${actualList.join(',')}`);
    }
  }
  if (expect.kar) {
    const template = instantiatePlanTemplate(pack, expect.kar.template);
    if (!template.ok) return [...problems, 'plan'];
    const compiled = compileCegSource({ source: run.fragment as never, image });
    if (!compiled.ok)
      return [
        ...problems,
        compiled.diagnostics.map((item) => item.code).join(',') || 'compile',
      ];
    const session = createKarSession({ image, graph: compiled.sidecar });
    const result = evaluateKar(session, {
      proposition: expect.kar.proposition,
      plan: template.plan,
    });
    if (result.status !== expect.kar.status)
      problems.push(`kar ${result.status}`);
  }
  return problems;
}

function relationKey(relation: {
  from: string;
  type: string;
  to: string;
}): string {
  return JSON.stringify([relation.from, relation.type, relation.to]);
}

function bindingKey(
  binding: {
    concept: string;
    requirements: string[];
    authority?: number;
    validFrom?: string;
    validUntil?: string;
  },
  evidence: string
): string {
  return JSON.stringify([
    binding.concept,
    evidence,
    [...binding.requirements].sort(compareText),
    binding.authority ?? null,
    binding.validFrom ?? null,
    binding.validUntil ?? null,
  ]);
}

export function domainFixtureDiagnostic(message: string): CegDiagnostic {
  return diagnostic('error', 'CEG_DOMAIN_FIXTURE', 'fixtures', message);
}
