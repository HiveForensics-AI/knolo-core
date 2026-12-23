import type { Plan } from '../types.js';
import {
  diagnostic,
  isReservedObjectKey,
  type CegDiagnostic,
} from './diagnostics.js';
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
  | {
      ok: true;
      cases: KarCoveragePackCase[];
      domainPack: { id: string; version: string; root: string };
    }
  | { ok: false; diagnostics: CegDiagnostic[] };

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

function ownProp(record: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
}

function safeReadOwnRecord(
  record: Record<string, unknown>,
  path: string,
  diagnostics: CegDiagnostic[]
): Record<string, unknown> | null {
  try {
    const out: Record<string, unknown> = Object.create(null);
    const keys = Object.keys(record);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      Object.defineProperty(out, key, {
        value: record[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } catch {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_DOMAIN_PLAN_INVALID',
        path,
        `Unable to read ${path || 'input'} properties.`
      )
    );
    return null;
  }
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
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          '',
          'Coverage pack input must be an object.'
        ),
      ],
    };
  }
  let rawPack: unknown;
  let rawTemplates: unknown;
  let rawProposition: unknown;
  let rawQueries: unknown;
  try {
    rawPack = ownProp(input, 'pack');
    rawTemplates = ownProp(input, 'templates');
    rawProposition = ownProp(input, 'proposition');
    rawQueries = ownProp(input, 'queries');
  } catch {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          '',
          'Coverage pack input could not be read.'
        ),
      ],
    };
  }
  if (!isPlainRecord(rawPack)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          'pack',
          'Domain pack must provide planTemplates.'
        ),
      ],
    };
  }
  const ownPack = safeReadOwnRecord(rawPack, 'pack', diagnostics);
  if (!ownPack) {
    return { ok: false, diagnostics };
  }
  if (!isPlainRecord(ownProp(ownPack, 'planTemplates'))) {
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          'pack',
          'Domain pack must provide planTemplates.'
        ),
      ],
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
        diagnostic(
          'error',
          'CEG_DOMAIN_INVALID',
          'pack',
          'Domain pack id and version must be valid tokens.'
        ),
      ],
    };
  }
  const selected = selectTemplates(pack, rawTemplates, diagnostics);
  const propositions = propositionsFor(
    selected,
    rawProposition as string | undefined,
    rawQueries as Record<string, string> | undefined,
    diagnostics
  );
  if (diagnostics.length > 0 || !selected || !propositions)
    return { ok: false, diagnostics };
  const cases: KarCoveragePackCase[] = [];
  for (const name of selected) {
    const instantiated = instantiatePlanTemplate(pack, name);
    if (!instantiated.ok) {
      diagnostics.push(...instantiated.diagnostics);
      continue;
    }
    cases.push({
      id: name,
      proposition: propositions[name],
      plan: instantiated.plan,
    });
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return {
    ok: true,
    cases,
    domainPack: {
      id: pack.id,
      version: pack.version,
      root: domainPackRoot(pack),
    },
  };
}

function selectTemplates(
  pack: DomainPackV1,
  templates: unknown,
  diagnostics: CegDiagnostic[]
): string[] | null {
  const known = new Set(Object.keys(pack.planTemplates));
  let names: unknown[];
  if (templates === undefined) {
    names = [...known].sort(compareText);
  } else {
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(templates);
    } catch {
      isArr = false;
    }
    if (!isArr) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          'templates',
          'templates must be an array of plan template names.'
        )
      );
      return null;
    }
    names = [];
    try {
      const arr = templates as readonly unknown[];
      const len = arr.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DOMAIN_PLAN_INVALID',
            'templates',
            'templates array length is invalid.'
          )
        );
        return null;
      }
      if (Object.keys(arr).length < len) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DOMAIN_PLAN_INVALID',
            'templates',
            'templates must be a dense array.'
          )
        );
        return null;
      }
      for (let index = 0; index < len; index += 1) {
        if (!REFLECT_APPLY(HAS_OWN, arr, [index])) {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_DOMAIN_PLAN_INVALID',
              `templates[${index}]`,
              'Plan template name is invalid.'
            )
          );
          return null;
        }
        names.push(arr[index]);
        if (arr.length !== len) {
          diagnostics.push(
            diagnostic(
              'error',
              'CEG_DOMAIN_PLAN_INVALID',
              'templates',
              'templates array length mutated during traversal.'
            )
          );
          return null;
        }
      }
    } catch {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          'templates',
          'templates array could not be read.'
        )
      );
      return null;
    }
  }
  if (names.length === 0) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_DOMAIN_PLAN_INVALID',
        'planTemplates',
        'Select at least one plan template.'
      )
    );
    return null;
  }
  const seen = new Set<string>();
  const validNames: string[] = [];
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index];
    if (
      typeof name !== 'string' ||
      !validToken(name) ||
      isReservedObjectKey(name)
    ) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          `templates[${index}]`,
          'Plan template name is invalid.'
        )
      );
      continue;
    }
    if (seen.has(name)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          `templates.${name}`,
          `Plan template "${name}" is duplicated.`
        )
      );
      continue;
    }
    seen.add(name);
    if (!known.has(name)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          `planTemplates.${name}`,
          `Plan template "${name}" is missing.`
        )
      );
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
  diagnostics: CegDiagnostic[]
): Record<string, string> | null {
  if (!names) return null;
  if (queries !== undefined) {
    if (!isPlainRecord(queries)) {
      diagnostics.push(
        diagnostic(
          'error',
          'CEG_DOMAIN_PLAN_INVALID',
          'queries',
          'Queries must be an object of template name to proposition.'
        )
      );
      return null;
    }
    const snapshot = safeReadOwnRecord(queries, 'queries', diagnostics);
    if (!snapshot) return null;
    const wanted = new Set(names);
    for (const key of Object.keys(snapshot)) {
      if (!wanted.has(key)) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DOMAIN_PLAN_INVALID',
            `queries.${key}`,
            `Query "${key}" does not match a selected template.`
          )
        );
      }
    }
    const out: Record<string, string> = Object.create(null);
    for (const name of names) {
      const value = ownProp(snapshot, name);
      if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        hasControl(value)
      ) {
        diagnostics.push(
          diagnostic(
            'error',
            'CEG_DOMAIN_PLAN_INVALID',
            `queries.${name}`,
            `Proposition for "${name}" must be a non-empty string without control characters.`
          )
        );
        continue;
      }
      out[name] = value;
    }
    return diagnostics.length > 0 ? null : out;
  }
  if (
    typeof proposition !== 'string' ||
    proposition.trim().length === 0 ||
    hasControl(proposition)
  ) {
    diagnostics.push(
      diagnostic(
        'error',
        'CEG_DOMAIN_PLAN_INVALID',
        'proposition',
        'One proposition is required unless queries are supplied.'
      )
    );
    return null;
  }
  const out: Record<string, string> = Object.create(null);
  for (const name of names) out[name] = proposition;
  return out;
}

function validToken(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 128 &&
    !hasControl(value) &&
    !/\s/u.test(value)
  );
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
