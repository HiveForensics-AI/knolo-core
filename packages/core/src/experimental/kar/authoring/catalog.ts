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
    let message = 'Image rejected.';
    let code = 'KAR_IMAGE_REJECTED';
    try {
      if (error instanceof KarError) {
        message = typeof error.message === 'string' ? error.message : message;
        code = typeof error.code === 'string' ? error.code : code;
      } else if (error instanceof Error) {
        message = typeof error.message === 'string' ? error.message : message;
      }
    } catch {
      message = 'Image rejected.';
      code = 'KAR_IMAGE_REJECTED';
    }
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

type NormalizedSelector =
  | { strategy: 'objectId'; objectId: string }
  | { strategy: 'locator'; locator: string }
  | { strategy: 'source'; source: string; namespace?: string }
  | { strategy: 'meta'; entries: Array<[string, string]> };

function normalizeSelector(selector: unknown): NormalizedSelector | null {
  if (!isPlainRecord(selector)) return null;
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(selector)) {
    const value = selector[key];
    if (value !== undefined && !ALLOWED_SELECTOR_KEYS.has(key)) return null;
    snapshot[key] = value;
  }
  let chosen: (typeof SELECTOR_STRATEGIES)[number] | null = null;
  for (const strategy of SELECTOR_STRATEGIES) {
    if (hasOwn(snapshot, strategy) && snapshot[strategy] !== undefined) {
      if (chosen !== null) return null;
      chosen = strategy;
    }
  }
  if (chosen === null) return null;
  const hasNamespace =
    hasOwn(snapshot, 'namespace') && snapshot.namespace !== undefined;
  if (
    hasNamespace &&
    (chosen !== 'source' || typeof snapshot.namespace !== 'string')
  )
    return null;

  if (chosen === 'objectId') {
    return typeof snapshot.objectId === 'string'
      ? { strategy: 'objectId', objectId: snapshot.objectId }
      : null;
  }
  if (chosen === 'locator') {
    return typeof snapshot.locator === 'string'
      ? { strategy: 'locator', locator: snapshot.locator }
      : null;
  }
  if (chosen === 'source') {
    if (typeof snapshot.source !== 'string') return null;
    return hasNamespace
      ? {
          strategy: 'source',
          source: snapshot.source,
          namespace: snapshot.namespace as string,
        }
      : { strategy: 'source', source: snapshot.source };
  }
  if (!isPlainRecord(snapshot.meta)) return null;
  const metaRecord = snapshot.meta;
  const keys = Object.keys(metaRecord);
  if (keys.length === 0) return null;
  const entries: Array<[string, string]> = [];
  for (const key of keys) {
    const value = metaRecord[key];
    if (typeof value !== 'string') return null;
    entries.push([key, value]);
  }
  return { strategy: 'meta', entries };
}

export function resolveEvidenceSelector(
  selector: CegEvidenceSelector,
  catalog: EvidenceCatalog,
  path: string
):
  | { ok: true; id: string; text: string }
  | { ok: false; diagnostic: CegDiagnostic } {
  const normalized = normalizeSelector(selector);
  let rawObjects: unknown;
  let objectsIsArray = false;
  if (normalized && isPlainRecord(catalog)) {
    try {
      if (hasOwn(catalog, 'objects')) {
        rawObjects = catalog.objects;
        objectsIsArray = Array.isArray(rawObjects);
      }
    } catch {
      objectsIsArray = false;
    }
  }
  if (!normalized || !objectsIsArray) {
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
  const objectList = rawObjects as unknown[];
  const matches: Array<{ id: string; text: string }> = [];
  for (let i = 0; i < objectList.length; i += 1) {
    if (!hasOwn(objectList, i)) continue;
    const matched = matchEvidenceObject(normalized, objectList[i]);
    if (matched) matches.push(matched);
  }
  if (matches.length === 0) {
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
  return { ok: true, id: matches[0].id, text: matches[0].text };
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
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
const BOXED_VALUE_OF_FNS = [
  String.prototype.valueOf,
  Number.prototype.valueOf,
  Boolean.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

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
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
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
  for (const fn of BOXED_VALUE_OF_FNS) {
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
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (
      proto !== Object.prototype &&
      proto !== null &&
      REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])
    ) {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}

const ALLOWED_SELECTOR_KEYS = new Set([
  'objectId',
  'source',
  'namespace',
  'locator',
  'meta',
]);
const SELECTOR_STRATEGIES = ['objectId', 'source', 'locator', 'meta'] as const;

function matchEvidenceObject(
  selector: NormalizedSelector,
  object: unknown
): { id: string; text: string } | null {
  if (!isPlainRecord(object)) return null;
  const id = hasOwn(object, 'id') ? object.id : undefined;
  const text = hasOwn(object, 'text') ? object.text : undefined;
  if (typeof id !== 'string' || typeof text !== 'string') return null;

  if (selector.strategy === 'objectId') {
    return id === selector.objectId ? { id, text } : null;
  }
  if (selector.strategy === 'locator') {
    const locator = hasOwn(object, 'locator') ? object.locator : undefined;
    return locator === selector.locator ? { id, text } : null;
  }
  if (selector.strategy === 'source') {
    const source = hasOwn(object, 'source') ? object.source : undefined;
    if (source !== selector.source) return null;
    if (selector.namespace !== undefined) {
      const namespace = hasOwn(object, 'namespace')
        ? object.namespace
        : undefined;
      if (namespace !== selector.namespace) return null;
    }
    return { id, text };
  }
  const objectMeta = hasOwn(object, 'meta') ? object.meta : undefined;
  if (!isPlainRecord(objectMeta)) return null;
  for (const [key, value] of selector.entries) {
    if (key === 'kind') {
      const kind = hasOwn(object, 'kind') ? object.kind : undefined;
      if (kind !== value) return null;
      continue;
    }
    if (!hasOwn(objectMeta, key) || objectMeta[key] !== value) return null;
  }
  return { id, text };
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
  if (
    hasOwn(object.meta, 'source') &&
    typeof object.meta.source === 'string' &&
    object.meta.source.length > 0
  )
    row.source = object.meta.source;
  if (
    hasOwn(object.meta, 'namespace') &&
    typeof object.meta.namespace === 'string' &&
    object.meta.namespace.length > 0
  )
    row.namespace = object.meta.namespace;
  if (
    hasOwn(object.meta, 'locator') &&
    typeof object.meta.locator === 'string' &&
    object.meta.locator.length > 0
  )
    row.locator = object.meta.locator;
  return row;
}
