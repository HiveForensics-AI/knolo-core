import type { KnowledgeObjectV1 } from '../../../knowledge_image_v5.js';
import {
  projectKnowledgeImage,
  openKarImage,
  type KarImageInput,
} from '../v5.js';
import { KarError } from '../types.js';
import { diagnostic, type CegDiagnostic } from './diagnostics.js';
import type { CegEvidenceSelector } from './model.js';

export type EvidenceObject = {
  id: string;
  kind: string;
  source?: string;
  namespace?: string;
  locator?: string;
  meta: Record<string, string>;
  text: string;
};

export type EvidenceCatalog = {
  objects: EvidenceObject[];
  stateRoot: string;
  objectRoot: string;
  commitDigest: string;
  knowledgeRoot: string;
};

export function openEvidenceCatalog(
  image: KarImageInput
):
  | { ok: true; catalog: EvidenceCatalog }
  | { ok: false; diagnostics: CegDiagnostic[] } {
  try {
    const mounted = openKarImage(image);
    const projected = projectKnowledgeImage(mounted);
    const objects = mounted.objects.map((object) =>
      toEvidenceObject(object, projected.objects.get(object.id)?.text ?? '')
    );
    return {
      ok: true,
      catalog: {
        objects,
        stateRoot: projected.stateRoot,
        objectRoot: projected.objectRoot,
        commitDigest: projected.commitDigest,
        knowledgeRoot: projected.knowledgeRoot,
      },
    };
  } catch (error) {
    const message =
      error instanceof KarError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Image rejected.';
    const code = error instanceof KarError ? error.code : 'KAR_IMAGE_REJECTED';
    return {
      ok: false,
      diagnostics: [
        diagnostic(
          'error',
          code === 'KAR_IMAGE_REJECTED' ? 'CEG_IMAGE_REJECTED' : code,
          'image',
          message
        ),
      ],
    };
  }
}

export function resolveEvidenceSelector(
  selector: CegEvidenceSelector,
  catalog: EvidenceCatalog,
  path: string
):
  | { ok: true; id: string; text: string }
  | { ok: false; diagnostic: CegDiagnostic } {
  if (!isPlainRecord(catalog) || !hasOwn(catalog, 'objects')) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'No Knowledge Image object matches this evidence selector.'
      ),
    };
  }
  const rawObjects = catalog.objects;
  if (!Array.isArray(rawObjects)) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'No Knowledge Image object matches this evidence selector.'
      ),
    };
  }
  const len = rawObjects.length;
  const matches: Array<{ id: string; text: string }> = [];
  const differs = quickMismatch(selector);
  for (let i = 0; i < len; i += 1) {
    if (rawObjects.length !== len) {
      return {
        ok: false,
        diagnostic: diagnostic(
          'error',
          'CEG_EVIDENCE_NOT_FOUND',
          path,
          'No Knowledge Image object matches this evidence selector.'
        ),
      };
    }
    if (!Object.prototype.hasOwnProperty.call(rawObjects, i)) {
      return {
        ok: false,
        diagnostic: diagnostic(
          'error',
          'CEG_EVIDENCE_NOT_FOUND',
          path,
          'No Knowledge Image object matches this evidence selector.'
        ),
      };
    }
    const object = rawObjects[i];
    if (rawObjects.length !== len) {
      return {
        ok: false,
        diagnostic: diagnostic(
          'error',
          'CEG_EVIDENCE_NOT_FOUND',
          path,
          'No Knowledge Image object matches this evidence selector.'
        ),
      };
    }
    if (!differs(object) && selectorMatches(selector, object)) {
      if (!isPlainRecord(object)) {
        return {
          ok: false,
          diagnostic: diagnostic(
            'error',
            'CEG_EVIDENCE_NOT_FOUND',
            path,
            'No Knowledge Image object matches this evidence selector.'
          ),
        };
      }
      const id = hasOwn(object, 'id') ? object.id : undefined;
      const text = hasOwn(object, 'text') ? object.text : undefined;
      if (typeof id !== 'string' || typeof text !== 'string') {
        return {
          ok: false,
          diagnostic: diagnostic(
            'error',
            'CEG_EVIDENCE_NOT_FOUND',
            path,
            'No Knowledge Image object matches this evidence selector.'
          ),
        };
      }
      matches.push({ id, text });
    }
  }
  if (rawObjects.length !== len || matches.length === 0) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_NOT_FOUND',
        path,
        'No Knowledge Image object matches this evidence selector.'
      ),
    };
  }
  if (matches.length > 1) {
    return {
      ok: false,
      diagnostic: diagnostic(
        'error',
        'CEG_EVIDENCE_AMBIGUOUS',
        path,
        `Evidence selector matches ${matches.length} objects. Name an objectId.`
      ),
    };
  }
  return { ok: true, id: matches[0]!.id, text: matches[0]!.text };
}

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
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
const SENTINEL_TARGET = {};
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const NOOP = () => {};

function hasExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    // not a Date
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (MAP_SIZE) {
    try {
      MAP_SIZE.call(value);
      return true;
    } catch {
      // not a Map
    }
  }
  if (SET_SIZE) {
    try {
      SET_SIZE.call(value);
      return true;
    } catch {
      // not a Set
    }
  }
  try {
    WEAK_MAP_HAS.call(value as WeakMap<object, unknown>, value);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    WEAK_SET_HAS.call(value as WeakSet<object>, value);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    // not a Promise
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Boolean
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Number
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed String
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    // not a boxed Symbol
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      // not a boxed BigInt
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function hasOwn(record: object, key: string): boolean {
  return HAS_OWN.call(record, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  return !hasExoticBrand(value);
}

const ALLOWED_SELECTOR_KEYS = new Set([
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
]);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;
const QUICK_FIELDS = [
  ['objectId', 'id'],
  ['source', 'source'],
  ['locator', 'locator'],
] as const;

/**
 * Compares one string of the selector first. That is much cheaper than the
 * plain-record checks in selectorMatches(), and nearly every object differs.
 * It only says "differs" where selectorMatches() returns false.
 */
function quickMismatch(
  selector: CegEvidenceSelector
): (object: unknown) => boolean {
  let wanted: ReturnType<typeof quickValue> = null;
  try {
    wanted = quickValue(selector);
  } catch {
    // A Proxy that throws. selectorMatches() decides.
  }
  if (!wanted) return () => false;
  const { field, metaKey, value } = wanted;
  return (object) => {
    try {
      const record = object as Record<string, unknown>;
      const actual =
        metaKey === undefined
          ? record[field]
          : (record.meta as Record<string, unknown>)[metaKey];
      return actual !== value;
    } catch {
      return false;
    }
  };
}

function quickValue(
  selector: unknown
): { field: string; metaKey?: string; value: string } | null {
  if (!isPlainRecord(selector)) return null;
  for (const [key, field] of QUICK_FIELDS) {
    const value = Object.getOwnPropertyDescriptor(selector, key)?.value;
    if (typeof value === 'string') return { field, value };
  }
  const meta = Object.getOwnPropertyDescriptor(selector, 'meta')?.value;
  if (!isPlainRecord(meta)) return null;
  const [key] = Object.keys(meta);
  const value =
    key && (Object.getOwnPropertyDescriptor(meta, key)?.value as unknown);
  if (typeof value !== 'string') return null;
  return key === 'kind'
    ? { field: 'kind', value }
    : { field: 'meta', metaKey: key, value };
}

function selectorMatches(
  selector: CegEvidenceSelector,
  object: unknown
): boolean {
  if (!isPlainRecord(selector) || !isPlainRecord(object)) return false;
  const record = selector as Record<string, unknown>;
  const snapped: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(record)) {
    const val = record[key];
    if (val !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return false;
    snapped[key] = val;
  }
  let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
  for (const strategy of SELECTOR_STRATEGIES) {
    if (hasOwn(snapped, strategy) && snapped[strategy] !== undefined) {
      if (chosen !== null) return false;
      chosen = strategy;
    }
  }
  if (chosen === null) return false;
  const nsVal = hasOwn(snapped, 'namespace') ? snapped.namespace : undefined;
  const hasNamespace = nsVal !== undefined;
  if (hasNamespace && (chosen !== 'source' || typeof nsVal !== 'string'))
    return false;

  if (chosen === 'objectId')
    return (
      typeof snapped.objectId === 'string' && object.id === snapped.objectId
    );
  if (chosen === 'locator')
    return (
      typeof snapped.locator === 'string' && object.locator === snapped.locator
    );
  if (chosen === 'source') {
    if (typeof snapped.source !== 'string' || object.source !== snapped.source)
      return false;
    if (hasNamespace && object.namespace !== nsVal) return false;
    return true;
  }
  const selectorMeta = snapped.meta;
  const objectMeta = hasOwn(object, 'meta') ? object.meta : undefined;
  if (!isPlainRecord(selectorMeta) || !isPlainRecord(objectMeta)) return false;
  const entries = Object.entries(selectorMeta);
  if (entries.length === 0) return false;
  for (const [key, value] of entries) {
    if (typeof value !== 'string') return false;
    if (key === 'kind') {
      if (object.kind !== value) return false;
      continue;
    }
    if (!hasOwn(objectMeta, key) || objectMeta[key] !== value) return false;
  }
  return true;
}

function toEvidenceObject(
  object: KnowledgeObjectV1,
  text: string
): EvidenceObject {
  const meta: Record<string, string> = {};
  for (const [key, value] of Object.entries(object.meta)) {
    if (typeof value === 'string') {
      Object.defineProperty(meta, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  const row: EvidenceObject = { id: object.id, kind: object.kind, meta, text };
  if (hasOwn(meta, 'source') && meta.source.length > 0)
    row.source = meta.source;
  if (hasOwn(meta, 'namespace') && meta.namespace.length > 0)
    row.namespace = meta.namespace;
  if (hasOwn(meta, 'locator') && meta.locator.length > 0)
    row.locator = meta.locator;
  return row;
}
