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
const OBJECT_TO_STRING = Object.prototype.toString;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const SENTINEL_TARGET = {};
const NOOP = (): void => {};

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // not a TypedArray
    }
  }
  if (
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(PROMISE_THEN, value, NOOP, NOOP) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      SENTINEL_TARGET
    ) ||
    hasIntrinsicSlot(ERROR_STACK, value) ||
    ERROR_IS_ERROR?.(value) === true
  ) {
    return true;
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    return OBJECT_TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
  } catch {
    return false;
  }
  return !isBuiltInExotic(value);
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return HAS_OWN.call(record, key) ? record[key] : undefined;
}

function isDenseArray(value: unknown): value is unknown[] {
  try {
    if (!Array.isArray(value)) return false;
    const len = value.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return false;
    }
    for (let i = 0; i < len; i += 1) {
      if (value.length !== len || !HAS_OWN.call(value, i)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sameStringArray(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function validateFixture(fixture: unknown, index: number): DomainFixture {
  if (!isPlainRecord(fixture)) {
    throw new TypeError(`Domain fixture at index ${index} must be an object.`);
  }
  const id = ownProp(fixture, 'id');
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new TypeError(
      `Domain fixture at index ${index} must have a non-empty string id.`
    );
  }
  const rawDocuments = ownProp(fixture, 'documents');
  if (!isDenseArray(rawDocuments)) {
    throw new TypeError(
      `Domain fixture "${id}" must have a dense documents array.`
    );
  }
  const documents: DomainFixture['documents'] = rawDocuments.map(
    (doc, docIndex) => {
      if (!isPlainRecord(doc)) {
        throw new TypeError(
          `Domain fixture "${id}" document[${docIndex}] must be an object.`
        );
      }
      const source = ownProp(doc, 'source');
      const text = ownProp(doc, 'text');
      if (typeof source !== 'string' || source.trim().length === 0) {
        throw new TypeError(
          `Domain fixture "${id}" document[${docIndex}].source must be a non-empty string.`
        );
      }
      if (typeof text !== 'string') {
        throw new TypeError(
          `Domain fixture "${id}" document[${docIndex}].text must be a string.`
        );
      }
      const rawMeta = ownProp(doc, 'meta');
      if (rawMeta === undefined) return { source, text };
      if (!isPlainRecord(rawMeta)) {
        throw new TypeError(
          `Domain fixture "${id}" document[${docIndex}].meta must be an object.`
        );
      }
      const meta: Record<string, string> = {};
      for (const [key, val] of Object.entries(rawMeta)) {
        if (typeof val !== 'string') {
          throw new TypeError(
            `Domain fixture "${id}" document[${docIndex}].meta.${key} must be a string.`
          );
        }
        meta[key] = val;
      }
      return { source, text, meta };
    }
  );
  const rawExpect = ownProp(fixture, 'expect');
  if (rawExpect !== undefined && !isPlainRecord(rawExpect)) {
    throw new TypeError(`Domain fixture "${id}" expect must be an object.`);
  }
  return rawExpect === undefined
    ? { id, documents }
    : { id, documents, expect: rawExpect as DomainFixture['expect'] };
}

export function testDomainFixtures(
  pack: DomainPackV1,
  fixtures: readonly DomainFixture[]
): DomainTestReport {
  if (!isPlainRecord(pack)) {
    throw new TypeError('testDomainFixtures requires a domain pack object.');
  }
  const packId = ownProp(pack, 'id');
  const packRules = ownProp(pack, 'rules');
  if (
    typeof packId !== 'string' ||
    packId.trim().length === 0 ||
    !isDenseArray(packRules)
  ) {
    throw new TypeError(
      'testDomainFixtures requires a domain pack with an own id and dense rules array.'
    );
  }
  if (!isDenseArray(fixtures)) {
    throw new TypeError('testDomainFixtures requires a dense fixtures array.');
  }
  const normalizedFixtures = fixtures.map((fixture, index) =>
    validateFixture(fixture, index)
  );
  const matched = new Set<string>();
  let proposalCount = 0;
  let diagnosticCount = 0;
  const results: DomainTestReport['fixtures'] = [];
  for (const fixture of normalizedFixtures) {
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
  const unmatchedRules = pack.rules
    .map((rule) => rule.id)
    .filter((id) => !matched.has(id))
    .sort(compareText);
  return {
    ok: results.every((result) => result.ok),
    domainPackRoot: domainPackRoot(pack),
    rules: pack.rules.length,
    matchedRules: [...matched].sort(compareText),
    unmatchedRules,
    proposalCount,
    diagnosticCount,
    fixtures: results,
  };
}

export function renderDomainTest(report: DomainTestReport): string {
  if (
    !isPlainRecord(report) ||
    !isDenseArray(ownProp(report, 'matchedRules')) ||
    !isDenseArray(ownProp(report, 'unmatchedRules')) ||
    !isDenseArray(ownProp(report, 'fixtures'))
  ) {
    throw new TypeError(
      'renderDomainTest requires a valid DomainTestReport object.'
    );
  }
  const lines = [
    report.ok ? 'CEG DOMAIN PASS' : 'CEG DOMAIN FAIL',
    `root             ${report.domainPackRoot}`,
    `rules            ${report.rules}`,
    `rules matched    ${report.matchedRules.length}`,
    `rules unmatched  ${report.unmatchedRules.join(', ') || '(none)'}`,
    `proposals        ${report.proposalCount}`,
    `diagnostics      ${report.diagnosticCount}`,
  ];
  for (const fixture of report.fixtures) {
    lines.push(
      `${fixture.ok ? 'pass' : 'fail'}  ${fixture.id}  ${fixture.message}`
    );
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
  const expectObj = (ownProp(
    fixture as unknown as Record<string, unknown>,
    'expect'
  ) ?? {}) as Record<string, unknown>;
  const problems: string[] = [];
  const expectConcepts = ownProp(expectObj, 'concepts');
  if (expectConcepts !== undefined) {
    if (
      !isDenseArray(expectConcepts) ||
      expectConcepts.some((item) => typeof item !== 'string')
    ) {
      problems.push('invalid expect.concepts');
    } else {
      const actual = Object.keys(run.fragment.concepts).sort(compareText);
      const wanted = [...(expectConcepts as string[])].sort(compareText);
      if (!sameStringArray(actual, wanted))
        problems.push(`concepts ${actual.join(',')}`);
    }
  }
  const expectRelations = ownProp(expectObj, 'relations');
  if (expectRelations !== undefined) {
    if (
      !isDenseArray(expectRelations) ||
      expectRelations.some(
        (rel) =>
          !isPlainRecord(rel) ||
          typeof ownProp(rel, 'from') !== 'string' ||
          typeof ownProp(rel, 'type') !== 'string' ||
          typeof ownProp(rel, 'to') !== 'string'
      )
    ) {
      problems.push('invalid expect.relations');
    } else {
      const actual = run.fragment.relations.map(relationKey).sort(compareText);
      const wanted = (
        expectRelations as Array<{ from: string; type: string; to: string }>
      )
        .map(relationKey)
        .sort(compareText);
      if (!sameStringArray(actual, wanted))
        problems.push(`relations ${actual.join('|')}`);
    }
  }
  const expectBindings = ownProp(expectObj, 'bindings');
  if (expectBindings !== undefined) {
    if (
      !isDenseArray(expectBindings) ||
      expectBindings.some(
        (binding) =>
          !isPlainRecord(binding) ||
          typeof ownProp(binding, 'concept') !== 'string' ||
          typeof ownProp(binding, 'source') !== 'string' ||
          !isDenseArray(ownProp(binding, 'requirements')) ||
          (ownProp(binding, 'requirements') as unknown[]).some(
            (req) => typeof req !== 'string'
          )
      )
    ) {
      problems.push('invalid expect.bindings');
    } else {
      const catalog = openEvidenceCatalog(image);
      if (!catalog.ok) return [...problems, 'catalog'];
      const bySource = new Map<string, string>();
      const ambiguousSources = new Set<string>();
      for (const object of catalog.catalog.objects) {
        if (!object.source) continue;
        if (bySource.has(object.source)) ambiguousSources.add(object.source);
        else bySource.set(object.source, object.id);
      }
      const typedBindings = expectBindings as Array<{
        concept: string;
        source: string;
        requirements: string[];
        authority?: number;
        validFrom?: string;
        validUntil?: string;
      }>;
      let bindingSourceProblem = false;
      for (const binding of typedBindings) {
        if (ambiguousSources.has(binding.source)) {
          problems.push(`ambiguous binding source ${binding.source}`);
          bindingSourceProblem = true;
        } else if (!bySource.has(binding.source)) {
          problems.push(`unknown binding source ${binding.source}`);
          bindingSourceProblem = true;
        }
      }
      if (!bindingSourceProblem) {
        const actual = run.fragment.bindings
          .map((binding) => bindingKey(binding, binding.evidence))
          .sort(compareText);
        const wanted = typedBindings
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
        if (!sameStringArray(actual, wanted))
          problems.push(`bindings ${actual.join('|')}`);
      }
    }
  }
  const expectDiagnosticCodes = ownProp(expectObj, 'diagnosticCodes');
  if (expectDiagnosticCodes !== undefined) {
    if (
      !isDenseArray(expectDiagnosticCodes) ||
      expectDiagnosticCodes.some((item) => typeof item !== 'string')
    ) {
      problems.push('invalid expect.diagnosticCodes');
    } else {
      const actual = run.diagnostics.map((item) => item.code).sort(compareText);
      const wanted = [...(expectDiagnosticCodes as string[])].sort(compareText);
      if (!sameStringArray(actual, wanted))
        problems.push(`diagnostics ${actual.join(',')}`);
    }
  }
  const expectKar = ownProp(expectObj, 'kar');
  if (expectKar !== undefined) {
    if (
      !isPlainRecord(expectKar) ||
      typeof ownProp(expectKar, 'template') !== 'string' ||
      typeof ownProp(expectKar, 'proposition') !== 'string' ||
      typeof ownProp(expectKar, 'status') !== 'string'
    ) {
      problems.push('invalid expect.kar');
    } else {
      const kar = expectKar as {
        template: string;
        proposition: string;
        status: string;
      };
      const template = instantiatePlanTemplate(pack, kar.template);
      if (!template.ok) return [...problems, 'plan'];
      const compiled = compileCegSource({
        source: run.fragment as never,
        image,
      });
      if (!compiled.ok)
        return [
          ...problems,
          compiled.diagnostics.map((item) => item.code).join(',') || 'compile',
        ];
      const session = createKarSession({ image, graph: compiled.sidecar });
      const result = evaluateKar(session, {
        proposition: kar.proposition,
        plan: template.plan,
      });
      if (result.status !== kar.status) problems.push(`kar ${result.status}`);
    }
  }
  return problems;
}

function relationKey(relation: {
  from: string;
  type: string;
  to: string;
}): string {
  return `${relation.from} ${relation.type} ${relation.to}`;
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
