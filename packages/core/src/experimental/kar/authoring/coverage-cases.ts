import type { Plan } from '../types.js';
import { diagnostic, isReservedObjectKey, type CegDiagnostic } from './diagnostics.js';
import {
  compareText,
  domainPackRoot,
  instantiatePlanTemplate,
  interpretDomainPack,
  type DomainPackV1,
} from './domain.js';

/**
 * Expand Domain Pack templates into coverage cases.
 * One proposition applies to every selected template unless `queries` replaces it.
 * Fixtures are not questions. This function does not compile a sidecar.
 */

export type KarCoveragePackCase = {
  id: string;
  proposition: string;
  plan: Plan;
};

export type KarCoveragePackExpansion =
  | { ok: true; cases: KarCoveragePackCase[]; domainPack: { id: string; version: string; root: string } }
  | { ok: false; diagnostics: CegDiagnostic[] };

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const WEAK_PROBE_BRAND: object = {};
const ERROR_IS_ERROR_BRAND = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const DATE_VALUE_OF_BRAND = Date.prototype.valueOf;
const MAP_HAS_BRAND = Map.prototype.has;
const SET_HAS_BRAND = Set.prototype.has;
const WEAK_MAP_HAS_BRAND = WeakMap.prototype.has;
const WEAK_SET_HAS_BRAND = WeakSet.prototype.has;
const WEAK_REF_DEREF_BRAND =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER_BRAND =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROMISE_THEN_BRAND = Promise.prototype.then;
const REGEXP_SOURCE_BRAND = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_BRAND = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_BRAND = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF_BRAND = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF_BRAND = Number.prototype.valueOf;
const STRING_VALUE_OF_BRAND = String.prototype.valueOf;
const SYMBOL_VALUE_OF_BRAND = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF_BRAND =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR_BRAND === 'function' && ERROR_IS_ERROR_BRAND(value)) {
    return true;
  }
  if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') return true;
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_BRAND) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  const calls: Array<[Function | undefined, unknown[]]> = [
    [DATE_VALUE_OF_BRAND, []],
    [MAP_HAS_BRAND, [undefined]],
    [SET_HAS_BRAND, [undefined]],
    [WEAK_MAP_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_SET_HAS_BRAND, [WEAK_PROBE_BRAND]],
    [WEAK_REF_DEREF_BRAND, []],
    [FINALIZATION_REGISTRY_UNREGISTER_BRAND, [WEAK_PROBE_BRAND]],
    [PROMISE_THEN_BRAND, [NOOP_BRAND, NOOP_BRAND]],
    [REGEXP_SOURCE_BRAND, []],
    [ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [SHARED_ARRAY_BUFFER_BYTE_LENGTH_BRAND, []],
    [DATA_VIEW_BYTE_LENGTH_BRAND, []],
    [BOOLEAN_VALUE_OF_BRAND, []],
    [NUMBER_VALUE_OF_BRAND, []],
    [STRING_VALUE_OF_BRAND, []],
    [SYMBOL_VALUE_OF_BRAND, []],
    [BIGINT_VALUE_OF_BRAND, []],
  ];
  for (const [fn, args] of calls) {
    if (!fn) continue;
    try {
      REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

// Array.isArray throws on a revoked Proxy, so treat that as not an array.
function isArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export function coverageCasesFromDomainPack(input: {
  pack: DomainPackV1;
  proposition?: string;
  templates?: readonly string[];
  queries?: Record<string, string>;
}): KarCoveragePackExpansion {
  const diagnostics: CegDiagnostic[] = [];
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', '', 'Coverage pack input must be an object.')],
    };
  }
  const rawPack = ownProp(input, 'pack');
  if (!isPlainRecord(rawPack)) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'pack', 'Domain pack must provide planTemplates.')],
    };
  }
  const ownPack: Record<string, unknown> = {};
  for (const key of Object.keys(rawPack)) {
    Object.defineProperty(ownPack, key, {
      value: rawPack[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  // Check the copy, so a planTemplates getter is read only once.
  if (!isPlainRecord(ownProp(ownPack, 'planTemplates'))) {
    return {
      ok: false,
      diagnostics: [diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'pack', 'Domain pack must provide planTemplates.')],
    };
  }
  const interpreted = interpretDomainPack(ownPack);
  if (!interpreted.ok) {
    return { ok: false, diagnostics: interpreted.diagnostics };
  }
  const pack = interpreted.pack;
  if (!validToken(pack.id) || !validToken(pack.version)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic('error', 'CEG_DOMAIN_INVALID', 'pack', 'Domain pack id and version must be valid tokens.'),
      ],
    };
  }
  const selected = selectTemplates(pack, ownProp(input, 'templates'), diagnostics);
  const propositions = propositionsFor(
    selected,
    ownProp(input, 'proposition') as string | undefined,
    ownProp(input, 'queries') as Record<string, string> | undefined,
    diagnostics,
  );
  if (diagnostics.length > 0 || !selected || !propositions) return { ok: false, diagnostics };
  const cases: KarCoveragePackCase[] = [];
  for (const name of selected) {
    const instantiated = instantiatePlanTemplate(pack, name);
    if (!instantiated.ok) {
      diagnostics.push(...instantiated.diagnostics);
      continue;
    }
    cases.push({ id: name, proposition: propositions[name], plan: instantiated.plan });
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return {
    ok: true,
    cases,
    domainPack: { id: pack.id, version: pack.version, root: domainPackRoot(pack) },
  };
}

function selectTemplates(pack: DomainPackV1, templates: unknown, diagnostics: CegDiagnostic[]): string[] | null {
  const known = new Set(Object.keys(pack.planTemplates));
  let names: unknown[];
  if (templates === undefined) {
    names = [...known].sort(compareText);
  } else {
    if (!isArray(templates)) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'templates', 'templates must be an array of plan template names.'));
      return null;
    }
    const templateCount = templates.length;
    names = [];
    for (let index = 0; index < templateCount && templates.length === templateCount; index += 1) {
      names.push(Object.prototype.hasOwnProperty.call(templates, index) ? templates[index] : undefined);
    }
    if (templates.length !== templateCount) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'templates', 'templates array mutated during traversal.'));
      return null;
    }
  }
  if (names.length === 0) {
    diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'planTemplates', 'Select at least one plan template.'));
    return null;
  }
  const seen = new Set<string>();
  const validNames: string[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index];
    if (typeof name !== 'string' || !validToken(name) || isReservedObjectKey(name)) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', `templates[${index}]`, 'Plan template name is invalid.'));
      continue;
    }
    if (seen.has(name)) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', `templates.${name}`, `Plan template "${name}" is duplicated.`));
      continue;
    }
    seen.add(name);
    if (!known.has(name)) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', `planTemplates.${name}`, `Plan template "${name}" is missing.`));
      continue;
    }
    validNames.push(name);
  }
  if (diagnostics.length > 0) return null;
  return validNames.sort(compareText);
}

function propositionsFor(
  names: string[] | null,
  proposition: string | undefined,
  queries: Record<string, string> | undefined,
  diagnostics: CegDiagnostic[],
): Record<string, string> | null {
  if (!names) return null;
  if (queries !== undefined) {
    if (!isPlainRecord(queries)) {
      diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'queries', 'Queries must be an object of template name to proposition.'));
      return null;
    }
    const wanted = new Set(names);
    for (const key of Object.keys(queries)) {
      if (!wanted.has(key)) {
        diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', `queries.${key}`, `Query "${key}" does not match a selected template.`));
      }
    }
    const out: Record<string, string> = Object.create(null);
    for (const name of names) {
      const value = ownProp(queries, name);
      if (typeof value !== 'string' || value.trim().length === 0 || hasControl(value)) {
        diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', `queries.${name}`, `Proposition for "${name}" must be a non-empty string without control characters.`));
        continue;
      }
      out[name] = value;
    }
    return diagnostics.length > 0 ? null : out;
  }
  if (typeof proposition !== 'string' || proposition.trim().length === 0 || hasControl(proposition)) {
    diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'proposition', 'One proposition is required unless queries are supplied.'));
    return null;
  }
  const out: Record<string, string> = Object.create(null);
  for (const name of names) out[name] = proposition;
  return out;
}

function validToken(value: string): boolean {
  return value.length > 0 && value.length <= 128 && !hasControl(value) && !/\s/u.test(value);
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
