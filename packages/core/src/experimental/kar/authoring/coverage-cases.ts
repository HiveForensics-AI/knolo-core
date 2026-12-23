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

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(
        SharedArrayBuffer.prototype,
        'byteLength'
      )?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF = (
  globalThis as unknown as { WeakRef?: { prototype: { deref: () => unknown } } }
).WeakRef?.prototype.deref;
const FINALIZATION_UNREGISTER = (
  globalThis as unknown as {
    FinalizationRegistry?: { prototype: { unregister: (token: object) => boolean } };
  }
).FinalizationRegistry?.prototype.unregister;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasOwn(record: object, key: PropertyKey): boolean {
  return HAS_OWN.call(record, key);
}

function hasErrorBrand(value: object): boolean {
  if (typeof ERROR_IS_ERROR === 'function') {
    return ERROR_IS_ERROR(value);
  }
  if (hasOwn(value, Symbol.toStringTag)) return false;
  const proto = Object.getPrototypeOf(value);
  if (
    proto !== null &&
    proto !== Object.prototype &&
    Symbol.toStringTag in value
  ) {
    return false;
  }
  try {
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  if (hasOwn(value, Symbol.toStringTag)) return true;
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try { ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try { DATA_VIEW_BYTE_LENGTH.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  if (WEAK_REF_DEREF) {
    try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ }
  }
  if (FINALIZATION_UNREGISTER) {
    try { FINALIZATION_UNREGISTER.call(value, {}); return true; } catch { /* not FinalizationRegistry */ }
  }
  return false;
}

// Array.isArray throws on a revoked Proxy, so callers treat that as not an array.
function isArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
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
    for (let index = 0; index < templateCount; index += 1) {
      if (templates.length !== templateCount) {
        diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'templates', 'templates array mutated during traversal.'));
        return null;
      }
      names.push(hasOwn(templates, index) ? templates[index] : undefined);
      if (templates.length !== templateCount) {
        diagnostics.push(diagnostic('error', 'CEG_DOMAIN_PLAN_INVALID', 'templates', 'templates array mutated during traversal.'));
        return null;
      }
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
