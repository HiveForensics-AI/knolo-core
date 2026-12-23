import type { Pack } from '../pack.runtime.js';
import type { SemanticSidecar } from './types.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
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

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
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

function describeField(value: unknown): string {
  try {
    return String(value);
  } catch {
    try {
      const json = JSON.stringify(value);
      if (json !== undefined) return json;
    } catch {
      // Fall through.
    }
    try {
      return REFLECT_APPLY(OBJ_TO_STRING, value, []) as string;
    } catch {
      return '[unprintable]';
    }
  }
}

function hashFnv1aText(hash: number, text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}

function snapshotStringArray(
  raw: unknown,
  fieldName: string,
  allowNull: boolean
): string[] {
  if (!isArraySafe(raw)) {
    throw new Error(`Invalid pack: ${fieldName} must be an array.`);
  }
  const len = raw.length;
  if (!isNonNegativeSafeInt(len)) {
    throw new Error(
      `Invalid pack: ${fieldName} length must be a safe integer.`
    );
  }
  const result: string[] = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwn(raw, i)) {
      throw new Error(
        `Invalid pack: ${fieldName} must not contain sparse holes.`
      );
    }
    const entry = raw[i];
    if (raw.length !== len) {
      throw new Error(`Invalid pack: ${fieldName} mutated during snapshot.`);
    }
    if (typeof entry !== 'string' && !(allowNull && entry === null)) {
      throw new Error(
        `Invalid pack: ${fieldName} entries must be ${allowNull ? 'strings or null' : 'strings'}.`
      );
    }
    result.push(entry ?? '');
  }
  return result;
}

export function createPackFingerprint(
  pack: Pick<Pack, 'blocks' | 'docIds' | 'meta'>
): string {
  if (!isPlainObject(pack)) {
    throw new Error('Invalid pack: expected a plain object.');
  }

  let version = 0;
  const rawMeta = hasOwn(pack, 'meta') ? pack.meta : undefined;
  if (rawMeta !== undefined) {
    if (!isPlainObject(rawMeta)) {
      throw new Error('Invalid pack: meta must be a plain object.');
    }
    const rawVersion = hasOwn(rawMeta, 'version') ? rawMeta.version : undefined;
    if (rawVersion !== undefined) {
      if (!isNonNegativeSafeInt(rawVersion)) {
        throw new Error(
          'Invalid pack: meta.version must be a non-negative safe integer.'
        );
      }
      version = rawVersion;
    }
  }

  const rawDocIds = hasOwn(pack, 'docIds') ? pack.docIds : undefined;
  const docIds =
    rawDocIds !== undefined
      ? snapshotStringArray(rawDocIds, 'docIds', true)
      : [];
  const rawBlocks = hasOwn(pack, 'blocks') ? pack.blocks : undefined;
  const blocks = snapshotStringArray(rawBlocks, 'blocks', false);

  let hash = 2166136261;
  hash = hashFnv1aText(hash, String(version));
  for (let i = 0; i < docIds.length; i += 1) {
    hash = hashFnv1aText(hash, docIds[i]);
  }
  for (let i = 0; i < blocks.length; i += 1) {
    hash = hashFnv1aText(hash, blocks[i]);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function serializeSidecar(sidecar: SemanticSidecar): string {
  const validated = validateSidecarObject(sidecar);
  return `${JSON.stringify(validated, null, 2)}\n`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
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

function hasOwn(value: object, key: string | number): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function isNonNegativeSafeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function validateSidecarObject(value: unknown): SemanticSidecar {
  if (!isPlainObject(value)) {
    throw new Error('Invalid semantic sidecar: expected a plain object.');
  }
  const version = hasOwn(value, 'version') ? value.version : undefined;
  if (version !== 1) {
    throw new Error(
      `Unsupported semantic sidecar version: ${describeField(version)}`
    );
  }
  const metric = hasOwn(value, 'metric') ? value.metric : undefined;
  if (metric !== 'cosine') {
    throw new Error(`Unsupported semantic metric: ${describeField(metric)}`);
  }
  const packFingerprint = hasOwn(value, 'packFingerprint')
    ? value.packFingerprint
    : undefined;
  if (typeof packFingerprint !== 'string' || !packFingerprint.trim()) {
    throw new Error(
      'Invalid semantic sidecar: packFingerprint must be a non-empty string.'
    );
  }
  const modelId = hasOwn(value, 'modelId') ? value.modelId : undefined;
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error(
      'Invalid semantic sidecar: modelId must be a non-empty string.'
    );
  }
  const dimension = hasOwn(value, 'dimension') ? value.dimension : undefined;
  if (!isNonNegativeSafeInt(dimension) || dimension < 1) {
    throw new Error(
      'Invalid semantic sidecar: dimension must be a positive safe integer.'
    );
  }
  const createdAt = hasOwn(value, 'createdAt') ? value.createdAt : undefined;
  if (typeof createdAt !== 'string' || !createdAt.trim()) {
    throw new Error(
      'Invalid semantic sidecar: createdAt must be a non-empty string.'
    );
  }
  const rawBlocks = hasOwn(value, 'blocks') ? value.blocks : undefined;
  if (!isArraySafe(rawBlocks)) {
    throw new Error('Invalid semantic sidecar: blocks must be an array.');
  }
  const blockLen = rawBlocks.length;
  if (!isNonNegativeSafeInt(blockLen)) {
    throw new Error(
      'Invalid semantic sidecar: blocks length must be a safe integer.'
    );
  }
  const seenIds = new Set<number>();
  const blocks: Array<{ blockId: number; vector: number[] }> = [];
  for (let i = 0; i < blockLen; i += 1) {
    if (!hasOwn(rawBlocks, i)) {
      throw new Error(
        'Invalid semantic sidecar: blocks must not contain sparse holes.'
      );
    }
    const entry = rawBlocks[i];
    if (rawBlocks.length !== blockLen) {
      throw new Error(
        'Invalid semantic sidecar: blocks mutated during validation.'
      );
    }
    if (!isPlainObject(entry)) {
      throw new Error(
        'Invalid semantic sidecar: each block entry must be a plain object.'
      );
    }
    const blockId = hasOwn(entry, 'blockId') ? entry.blockId : undefined;
    if (!isNonNegativeSafeInt(blockId) || seenIds.has(blockId)) {
      throw new Error(
        'Invalid semantic sidecar: blockId must be a unique non-negative safe integer.'
      );
    }
    const rawVector = hasOwn(entry, 'vector') ? entry.vector : undefined;
    if (!isArraySafe(rawVector) || rawVector.length !== dimension) {
      throw new Error(
        'Invalid semantic sidecar: vector must be an array matching dimension.'
      );
    }
    const vector: number[] = new Array(dimension);
    for (let j = 0; j < dimension; j += 1) {
      if (!hasOwn(rawVector, j)) {
        throw new Error(
          'Invalid semantic sidecar: vector must not contain sparse holes.'
        );
      }
      const coord = rawVector[j];
      if (rawVector.length !== dimension) {
        throw new Error(
          'Invalid semantic sidecar: vector mutated during validation.'
        );
      }
      if (typeof coord !== 'number' || !Number.isFinite(coord)) {
        throw new Error(
          'Invalid semantic sidecar: vector entries must be finite numbers.'
        );
      }
      vector[j] = coord === 0 ? 0 : coord;
    }
    seenIds.add(blockId);
    blocks.push({ blockId, vector });
  }
  return {
    version: 1,
    packFingerprint,
    modelId,
    dimension,
    metric: 'cosine',
    createdAt,
    blocks,
  };
}

export function parseSidecar(raw: string): SemanticSidecar {
  if (typeof raw !== 'string') {
    throw new Error('Invalid semantic sidecar: expected a JSON string.');
  }
  const parsed: unknown = JSON.parse(raw);
  return validateSidecarObject(parsed);
}

export function validateSidecarForPack(input: {
  sidecar: SemanticSidecar;
  pack: Pick<Pack, 'blocks' | 'docIds' | 'meta'>;
  modelId: string;
}): void {
  if (
    !isPlainObject(input) ||
    !hasOwn(input, 'sidecar') ||
    !hasOwn(input, 'pack') ||
    !hasOwn(input, 'modelId')
  ) {
    throw new Error(
      'Invalid semantic sidecar validation input: expected own sidecar, pack, and modelId.'
    );
  }
  const rawSidecar = input.sidecar;
  const rawPack = input.pack;
  const modelId = input.modelId;
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error(
      'Invalid semantic sidecar validation input: modelId must be a non-empty string.'
    );
  }
  const sidecar = validateSidecarObject(rawSidecar);
  const expectedFingerprint = createPackFingerprint(
    rawPack as Pick<Pack, 'blocks' | 'docIds' | 'meta'>
  );
  if (sidecar.packFingerprint !== expectedFingerprint) {
    throw new Error(
      `Semantic sidecar pack fingerprint mismatch: expected ${expectedFingerprint}, got ${sidecar.packFingerprint}. Regenerate the sidecar for this pack.`
    );
  }
  if (sidecar.modelId !== modelId) {
    throw new Error(
      `Semantic model mismatch: sidecar model is ${sidecar.modelId}, but query provider is ${modelId}. Use the same embedding model or regenerate the sidecar.`
    );
  }
}
