import type { Pack } from '../pack.runtime.js';
import type { SemanticSidecar } from './types.js';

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
  if (!isArray(raw)) {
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
  hash = hashFnv1aText(hash, `:${docIds.length}:`);
  for (let i = 0; i < docIds.length; i += 1) {
    const id = docIds[i];
    hash = hashFnv1aText(hash, `${id.length}:${id}:`);
  }
  hash = hashFnv1aText(hash, `${blocks.length}:`);
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    hash = hashFnv1aText(hash, `${block.length}:${block}:`);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function serializeSidecar(sidecar: SemanticSidecar): string {
  return `${JSON.stringify(validateSidecarObject(sidecar), null, 2)}\n`;
}

const MAX_ARRAY_LENGTH = 0xffffffff;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean })
  .isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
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
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const NOOP = (): void => {};

function hasInternalSlot(
  fn: ((this: unknown) => unknown) | undefined,
  value: unknown
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isBuiltInExotic(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (TYPED_ARRAY_TAG_GETTER) {
    try {
      if (TYPED_ARRAY_TAG_GETTER.call(value) !== undefined) return true;
    } catch {
      /* not a TypedArray */
    }
  }
  if (hasInternalSlot(DATA_VIEW_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value)) return true;
  if (hasInternalSlot(MAP_SIZE_GETTER, value)) return true;
  if (hasInternalSlot(SET_SIZE_GETTER, value)) return true;
  if (hasInternalSlot(DATE_VALUE_OF, value)) return true;
  if (hasInternalSlot(REGEXP_SOURCE_GETTER, value)) return true;
  if (hasInternalSlot(NUMBER_VALUE_OF, value)) return true;
  if (hasInternalSlot(STRING_VALUE_OF, value)) return true;
  if (hasInternalSlot(BOOLEAN_VALUE_OF, value)) return true;
  if (hasInternalSlot(SYMBOL_VALUE_OF, value)) return true;
  if (hasInternalSlot(BIGINT_VALUE_OF, value)) return true;
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not a WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not a WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not a Promise */
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || isArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (ERROR_IS_ERROR?.(value) || value instanceof Error) return false;
    if (isBuiltInExotic(value)) return false;
    return OBJECT_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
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
  if (
    !isNonNegativeSafeInt(dimension) ||
    dimension < 1 ||
    dimension > MAX_ARRAY_LENGTH
  ) {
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
  if (!isArray(rawBlocks)) {
    throw new Error('Invalid semantic sidecar: blocks must be an array.');
  }
  const rawBlocksLen = rawBlocks.length;
  if (!isNonNegativeSafeInt(rawBlocksLen)) {
    throw new Error(
      'Invalid semantic sidecar: blocks length must be a safe integer.'
    );
  }
  const seenIds = new Set<number>();
  const blocks: Array<{ blockId: number; vector: number[] }> = [];
  for (let i = 0; i < rawBlocksLen; i += 1) {
    if (!hasOwn(rawBlocks, i)) {
      throw new Error(
        'Invalid semantic sidecar: blocks must not contain sparse holes.'
      );
    }
    const entry = rawBlocks[i];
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
    if (!isArray(rawVector) || rawVector.length !== dimension) {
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
  const pack = input.pack;
  const modelId = input.modelId;
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error(
      'Invalid semantic sidecar validation input: modelId must be a non-empty string.'
    );
  }
  const sidecar = validateSidecarObject(rawSidecar);
  assertSidecarCompatibility(sidecar, createPackFingerprint(pack), modelId);
}

function assertSidecarCompatibility(
  sidecar: SemanticSidecar,
  expectedFingerprint: string,
  modelId: string
): void {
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

// Mounted packs expose mutable arrays. Keep one shallow snapshot per live pack
// so repeated queries compare entries without hashing all the text.
const queryFingerprints = new WeakMap<
  Pack,
  {
    version: number;
    blocks: string[];
    docIds: Pack['docIds'];
    fingerprint: string;
  }
>();

function queryPackFingerprint(pack: Pack): string {
  const { blocks, docIds, meta } = pack;
  const cached = queryFingerprints.get(pack);
  if (
    cached &&
    cached.version === meta.version &&
    cached.blocks.length === blocks.length &&
    cached.docIds?.length === docIds?.length &&
    cached.blocks.every((text, i) => text === blocks[i]) &&
    (!cached.docIds || cached.docIds.every((id, i) => id === docIds?.[i]))
  ) {
    return cached.fingerprint;
  }
  const snapshot = { meta, blocks: blocks.slice(), docIds: docIds?.slice() };
  const fingerprint = createPackFingerprint(snapshot);
  queryFingerprints.set(pack, {
    version: meta.version,
    blocks: snapshot.blocks,
    docIds: snapshot.docIds,
    fingerprint,
  });
  return fingerprint;
}

// Share the CLI's compatibility rules without copying every vector on each
// query. Serialized sidecars already pass through parseSidecar.
export function validateQuerySidecar(
  sidecar: SemanticSidecar,
  pack: Pack,
  modelId: string | undefined,
  queryDimension: number
): void {
  assertSidecarCompatibility(
    sidecar,
    queryPackFingerprint(pack),
    modelId ?? sidecar.modelId
  );
  if (sidecar.dimension !== queryDimension) {
    throw new Error(
      `Semantic sidecar dimension mismatch: expected ${sidecar.dimension}, got ${queryDimension}. Use a query embedding from the same model as the sidecar.`
    );
  }
}

// Same text as String(value). An object that cannot be converted to a primitive
// (such as {"toString": 1}) makes String throw a TypeError; it is written as JSON instead.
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
    return Object.prototype.toString.call(value);
  }
}
