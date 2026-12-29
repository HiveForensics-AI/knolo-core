import { createKnowledgeImageV5 } from '../../../knowledge_image_v5.js';
import { createKarSession, evaluateKar } from '../session.js';
import { compileCegSource } from './compile.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import { compareText, domainPackRoot, instantiatePlanTemplate, type DomainPackV1 } from './domain.js';
import { openEvidenceCatalog } from './catalog.js';
import { runRuleProducer } from './rules.js';

export type DomainFixture = {
  id: string;
  documents: Array<{ source: string; text: string; meta?: Record<string, string> }>;
  expect?: {
    concepts?: string[];
    relations?: Array<{ from: string; type: string; to: string }>;
    bindings?: Array<{ concept: string; source: string; requirements: string[]; authority?: number; validFrom?: string; validUntil?: string }>;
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

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;
const NOOP = (): void => {};

function hasErrorBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value)) return true;
  if (hasOwn(value, Symbol.toStringTag)) return true;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype && Symbol.toStringTag in value) return true;
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasOwn(record: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function hasInternalSlot(fn: (() => unknown) | undefined, value: unknown): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    if (ArrayBuffer.isView(value)) return false;
    if (TYPED_ARRAY_TAG) {
      try {
        if (TYPED_ARRAY_TAG.call(value) !== undefined) return false;
      } catch {
        /* not a TypedArray */
      }
    }
    if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return false;
    if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
    if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return false;
    if (hasInternalSlot(MAP_SIZE, value)) return false;
    if (hasInternalSlot(SET_SIZE, value)) return false;
    if (hasInternalSlot(DATE_VALUE_OF, value)) return false;
    if (hasInternalSlot(REGEXP_SOURCE, value)) return false;
    if (hasInternalSlot(NUMBER_VALUE_OF, value)) return false;
    if (hasInternalSlot(STRING_VALUE_OF, value)) return false;
    if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return false;
    if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return false;
    if (hasInternalSlot(BIGINT_VALUE_OF, value)) return false;
    try { WEAK_MAP_HAS.call(value, value); return false; } catch { /* not a WeakMap */ }
    try { WEAK_SET_HAS.call(value, value); return false; } catch { /* not a WeakSet */ }
    try { PROMISE_THEN.call(value, NOOP, NOOP); return false; } catch { /* not a Promise */ }
    const weak = globalThis as unknown as {
      WeakRef?: { prototype: { deref: () => unknown } };
      FinalizationRegistry?: {
        prototype: { unregister: (token: object) => boolean };
      };
    };
    try {
      weak.WeakRef!.prototype.deref.call(value);
      return false;
    } catch {
      // not a WeakRef
    }
    try {
      weak.FinalizationRegistry!.prototype.unregister.call(value, {});
      return false;
    } catch {
      // not a FinalizationRegistry
    }
    if (hasErrorBrand(value)) return false;
    const tag = OBJECT_TO_STRING.call(value);
    if (tag === '[object Arguments]') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    // revoked proxies fail closed
    return false;
  }
}

function snapshotDenseArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`Domain test ${label} must be an array.`);
  }
  const len = value.length;
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwn(value, i)) {
      throw new TypeError(`Domain test ${label} must not contain sparse holes.`);
    }
    out.push(value[i]);
  }
  if (value.length !== len) {
    throw new TypeError(`Domain test ${label} mutated during validation.`);
  }
  return out;
}

function snapshotStringArray(value: unknown, label: string): string[] {
  const items = snapshotDenseArray(value, label);
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') {
      throw new TypeError(`Domain test ${label} entries must be strings.`);
    }
    out.push(item);
  }
  return out;
}

function snapshotMeta(value: unknown): Record<string, string> {
  if (value === undefined) return {};
  if (!isPlainRecord(value)) {
    throw new TypeError('Domain fixture document meta must be a plain object.');
  }
  const out: Record<string, string> = {};
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (typeof entry !== 'string') {
      throw new TypeError('Domain fixture document meta values must be strings.');
    }
    Object.defineProperty(out, key, {
      value: entry,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}

function snapshotExpect(value: unknown): DomainFixture['expect'] | undefined {
  if (value === undefined) return undefined;
  if (!isPlainRecord(value)) {
    throw new TypeError('Domain fixture expect must be a plain object.');
  }
  const out: NonNullable<DomainFixture['expect']> = {};
  const rawConcepts = ownField(value, 'concepts');
  if (rawConcepts !== undefined) {
    out.concepts = snapshotStringArray(rawConcepts, 'expect.concepts');
  }
  const rawRelations = ownField(value, 'relations');
  if (rawRelations !== undefined) {
    out.relations = snapshotDenseArray(rawRelations, 'expect.relations').map((item) => {
      if (!isPlainRecord(item)) {
        throw new TypeError('Domain fixture relation expectation must be a plain object.');
      }
      const from = ownField(item, 'from');
      const type = ownField(item, 'type');
      const to = ownField(item, 'to');
      if (typeof from !== 'string' || typeof type !== 'string' || typeof to !== 'string') {
        throw new TypeError('Domain fixture relation expectation requires string from, type, and to.');
      }
      return { from, type, to };
    });
  }
  const rawBindings = ownField(value, 'bindings');
  if (rawBindings !== undefined) {
    out.bindings = snapshotDenseArray(rawBindings, 'expect.bindings').map((item) => {
      if (!isPlainRecord(item)) {
        throw new TypeError('Domain fixture binding expectation must be a plain object.');
      }
      const concept = ownField(item, 'concept');
      const source = ownField(item, 'source');
      const requirements = snapshotStringArray(ownField(item, 'requirements'), 'expect.bindings[].requirements');
      const authority = ownField(item, 'authority');
      const validFrom = ownField(item, 'validFrom');
      const validUntil = ownField(item, 'validUntil');
      if (typeof concept !== 'string' || typeof source !== 'string') {
        throw new TypeError('Domain fixture binding expectation requires string concept and source.');
      }
      if (
        authority !== undefined &&
        (typeof authority !== 'number' || !Number.isFinite(authority) || Object.is(authority, -0))
      ) {
        throw new TypeError('Domain fixture binding authority must be a finite number.');
      }
      if (validFrom !== undefined && typeof validFrom !== 'string') {
        throw new TypeError('Domain fixture binding validFrom must be a string.');
      }
      if (validUntil !== undefined && typeof validUntil !== 'string') {
        throw new TypeError('Domain fixture binding validUntil must be a string.');
      }
      return {
        concept,
        source,
        requirements,
        ...(authority !== undefined ? { authority } : {}),
        ...(validFrom !== undefined ? { validFrom } : {}),
        ...(validUntil !== undefined ? { validUntil } : {}),
      };
    });
  }
  const rawDiagnosticCodes = ownField(value, 'diagnosticCodes');
  if (rawDiagnosticCodes !== undefined) {
    out.diagnosticCodes = snapshotStringArray(rawDiagnosticCodes, 'expect.diagnosticCodes');
  }
  const rawKar = ownField(value, 'kar');
  if (rawKar !== undefined) {
    if (!isPlainRecord(rawKar)) {
      throw new TypeError('Domain fixture kar expectation must be a plain object.');
    }
    const template = ownField(rawKar, 'template');
    const proposition = ownField(rawKar, 'proposition');
    const status = ownField(rawKar, 'status');
    if (typeof template !== 'string' || typeof proposition !== 'string' || typeof status !== 'string') {
      throw new TypeError('Domain fixture kar expectation requires string template, proposition, and status.');
    }
    out.kar = { template, proposition, status };
  }
  return out;
}

function snapshotFixture(value: unknown): DomainFixture {
  if (!isPlainRecord(value)) {
    throw new TypeError('Domain fixture must be a plain object.');
  }
  const id = ownField(value, 'id');
  if (typeof id !== 'string') {
    throw new TypeError('Domain fixture id must be a string.');
  }
  const documents = snapshotDenseArray(ownField(value, 'documents'), 'fixture.documents').map((doc) => {
    if (!isPlainRecord(doc)) {
      throw new TypeError('Domain fixture document must be a plain object.');
    }
    const source = ownField(doc, 'source');
    const text = ownField(doc, 'text');
    if (typeof source !== 'string' || typeof text !== 'string') {
      throw new TypeError('Domain fixture document requires string source and text.');
    }
    const meta = snapshotMeta(ownField(doc, 'meta'));
    return { source, text, meta };
  });
  const expect = snapshotExpect(ownField(value, 'expect'));
  return expect === undefined ? { id, documents } : { id, documents, expect };
}

export function testDomainFixtures(pack: DomainPackV1, fixtures: readonly DomainFixture[]): DomainTestReport {
  if (!isPlainRecord(pack)) {
    throw new TypeError('Domain pack must be a plain object.');
  }
  const packId = ownField(pack, 'id');
  if (typeof packId !== 'string' || packId.length === 0) {
    throw new TypeError('Domain pack id must be a non-empty string.');
  }
  const ruleIds = snapshotDenseArray(ownField(pack, 'rules'), 'pack.rules').map((rule) => {
    if (!isPlainRecord(rule)) {
      throw new TypeError('Domain pack rule must be a plain object.');
    }
    const ruleId = ownField(rule, 'id');
    if (typeof ruleId !== 'string') {
      throw new TypeError('Domain pack rule id must be a string.');
    }
    return ruleId;
  });
  const fixtureSnapshots = snapshotDenseArray(fixtures, 'fixtures').map(snapshotFixture);
  const matched = new Set<string>();
  let proposalCount = 0;
  let diagnosticCount = 0;
  const results: DomainTestReport['fixtures'] = [];
  for (const fixture of fixtureSnapshots) {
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
      results.push({ id: fixture.id, ok: false, message: ran.diagnostics.map((item) => item.code).join(',') });
      continue;
    }
    proposalCount += ran.run.proposals.length;
    diagnosticCount += ran.run.diagnostics.length;
    for (const observation of ran.run.observations) {
      if (observation.ruleId) matched.add(observation.ruleId);
    }
    const problems = checkFixture(pack, fixture, ran.run, image.bytes);
    results.push({ id: fixture.id, ok: problems.length === 0, message: problems.join('; ') || 'pass' });
  }
  const unmatchedRules = ruleIds.filter((id) => !matched.has(id)).sort(compareText);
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
  const ok = ownField(report, 'ok');
  const root = ownField(report, 'domainPackRoot');
  const rules = ownField(report, 'rules');
  const matchedRules = snapshotStringArray(ownField(report, 'matchedRules'), 'report.matchedRules');
  const unmatchedRules = snapshotStringArray(ownField(report, 'unmatchedRules'), 'report.unmatchedRules');
  const proposalCount = ownField(report, 'proposalCount');
  const diagnosticCount = ownField(report, 'diagnosticCount');
  const fixtures = snapshotDenseArray(ownField(report, 'fixtures'), 'report.fixtures').map((entry) => {
    if (!isPlainRecord(entry)) {
      throw new TypeError('Domain test report fixture entry must be a plain object.');
    }
    const entryId = ownField(entry, 'id');
    const entryOk = ownField(entry, 'ok');
    const message = ownField(entry, 'message');
    if (typeof entryId !== 'string' || typeof entryOk !== 'boolean' || typeof message !== 'string') {
      throw new TypeError('Domain test report fixture entry is malformed.');
    }
    return { id: entryId, ok: entryOk, message };
  });
  if (
    typeof ok !== 'boolean' ||
    typeof root !== 'string' ||
    typeof rules !== 'number' ||
    typeof proposalCount !== 'number' ||
    typeof diagnosticCount !== 'number'
  ) {
    throw new TypeError('Domain test report is malformed.');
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
  for (const fixture of fixtures) {
    lines.push(`${fixture.ok ? 'pass' : 'fail'}  ${fixture.id}  ${fixture.message}`);
  }
  return lines.join('\n');
}

function sameSortedStrings(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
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
  image: Uint8Array,
): string[] {
  const expect = fixture.expect ?? {};
  const problems: string[] = [];
  if (expect.concepts) {
    const actualList = Object.keys(run.fragment.concepts).sort(compareText);
    const wantedList = [...expect.concepts].sort(compareText);
    if (!sameSortedStrings(actualList, wantedList)) {
      problems.push(`concepts ${actualList.join(',')}`);
    }
  }
  if (expect.relations) {
    const actualCanonical = run.fragment.relations.map(canonicalRelationKey).sort(compareText);
    const wantedCanonical = expect.relations.map(canonicalRelationKey).sort(compareText);
    if (!sameSortedStrings(actualCanonical, wantedCanonical)) {
      const actualDisplay = run.fragment.relations.map(relationKey).sort(compareText).join('|');
      problems.push(`relations ${actualDisplay}`);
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
      const actualCanonical = run.fragment.bindings
        .map((binding) => canonicalBindingKey(binding, binding.evidence))
        .sort(compareText);
      const wantedCanonical = expect.bindings
        .map((binding) =>
          canonicalBindingKey(
            {
              concept: binding.concept,
              requirements: binding.requirements,
              authority: binding.authority,
              validFrom: binding.validFrom,
              validUntil: binding.validUntil,
            },
            bySource.get(binding.source) ?? '',
          ),
        )
        .sort(compareText);
      if (!sameSortedStrings(actualCanonical, wantedCanonical)) {
        const actualDisplay = run.fragment.bindings
          .map((binding) => bindingKey(binding, binding.evidence))
          .sort(compareText)
          .join('|');
        problems.push(`bindings ${actualDisplay}`);
      }
    }
  }
  if (expect.diagnosticCodes) {
    const actualList = run.diagnostics.map((item) => item.code).sort(compareText);
    const wantedList = [...expect.diagnosticCodes].sort(compareText);
    if (!sameSortedStrings(actualList, wantedList)) {
      problems.push(`diagnostics ${actualList.join(',')}`);
    }
  }
  if (expect.kar) {
    const template = instantiatePlanTemplate(pack, expect.kar.template);
    if (!template.ok) return [...problems, 'plan'];
    const compiled = compileCegSource({ source: run.fragment as never, image });
    if (!compiled.ok) return [...problems, compiled.diagnostics.map((item) => item.code).join(',') || 'compile'];
    const session = createKarSession({ image, graph: compiled.sidecar });
    const result = evaluateKar(session, { proposition: expect.kar.proposition, plan: template.plan });
    if (result.status !== expect.kar.status) problems.push(`kar ${result.status}`);
  }
  return problems;
}

function canonicalRelationKey(relation: { from: string; type: string; to: string }): string {
  return JSON.stringify([relation.from, relation.type, relation.to]);
}

function relationKey(relation: { from: string; type: string; to: string }): string {
  return `${relation.from} ${relation.type} ${relation.to}`;
}

function canonicalBindingKey(
  binding: {
    concept: string;
    requirements: string[];
    authority?: number;
    validFrom?: string;
    validUntil?: string;
  },
  evidence: string,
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

function bindingKey(
  binding: {
    concept: string;
    requirements: string[];
    authority?: number;
    validFrom?: string;
    validUntil?: string;
  },
  evidence: string,
): string {
  return [
    binding.concept,
    evidence,
    [...binding.requirements].sort(compareText).join(','),
    binding.authority ?? '',
    binding.validFrom ?? '',
    binding.validUntil ?? '',
  ].join(' ');
}

export function domainFixtureDiagnostic(message: string): CegDiagnostic {
  return diagnostic('error', 'CEG_DOMAIN_FIXTURE', 'fixtures', message);
}
