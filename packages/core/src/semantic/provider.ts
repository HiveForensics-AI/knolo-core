import type { EmbeddingProvider, SemanticQueryOptions } from './types.js';

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isNonEmptyFloat32Array(value: unknown): value is Float32Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return false;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Float32Array') return false;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Float32Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return false;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return false;
    }
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Float32Array).byteLength;
    if (byteLength <= 0) return false;
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Float32Array).byteOffset;
    const view = new Float32Array(
      buffer,
      byteOffset,
      byteLength / Float32Array.BYTES_PER_ELEMENT
    );
    for (let i = 0; i < view.length; i += 1) {
      if (!Number.isFinite(view[i])) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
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
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

export function ensureProviderModelId(
  options?: SemanticQueryOptions
): string | undefined {
  if (!isPlainRecord(options) || !hasOwn(options, 'provider')) return undefined;
  const providerCfg = options.provider;
  if (!isPlainRecord(providerCfg) || !hasOwn(providerCfg, 'modelId'))
    return undefined;
  const modelId = providerCfg.modelId;
  return typeof modelId === 'string' && modelId.trim().length > 0
    ? modelId
    : undefined;
}

export function assertProviderCompatible(
  options?: SemanticQueryOptions,
  provider?: EmbeddingProvider
): void {
  if (options === undefined) return;
  if (!isPlainRecord(options)) {
    throw new TypeError('Semantic query options must be a plain object.');
  }
  const enabled = hasOwn(options, 'enabled') ? options.enabled : undefined;
  if (enabled !== undefined && typeof enabled !== 'boolean') {
    throw new TypeError('semantic.enabled must be a boolean when provided.');
  }
  if (!enabled) return;

  const queryEmbedding = hasOwn(options, 'queryEmbedding')
    ? options.queryEmbedding
    : undefined;
  const hasEmbedding = queryEmbedding !== undefined;
  if (hasEmbedding) {
    if (!isNonEmptyFloat32Array(queryEmbedding)) {
      throw new Error(
        'semantic.queryEmbedding must be a non-empty Float32Array.'
      );
    }
  }

  if (!provider && !hasEmbedding) {
    throw new Error(
      'semantic.enabled=true requires either semantic.queryEmbedding or an EmbeddingProvider.'
    );
  }

  const providerModelId =
    provider !== undefined && typeof provider === 'object' && provider !== null
      ? (provider as { modelId?: unknown }).modelId
      : undefined;
  if (provider !== undefined) {
    if (typeof providerModelId !== 'string' || !providerModelId.trim()) {
      throw new Error(
        'Semantic EmbeddingProvider must expose a non-empty string modelId.'
      );
    }
    if (
      !hasEmbedding &&
      typeof (provider as { embedQuery?: unknown }).embedQuery !== 'function'
    ) {
      throw new Error(
        'Semantic EmbeddingProvider must expose an embedQuery function.'
      );
    }
  }

  const optProvider = hasOwn(options, 'provider')
    ? options.provider
    : undefined;
  if (optProvider !== undefined) {
    if (!isPlainRecord(optProvider)) {
      throw new Error('semantic.provider must be a plain object.');
    }
    const requestedModelId = hasOwn(optProvider, 'modelId')
      ? optProvider.modelId
      : undefined;
    if (requestedModelId !== undefined) {
      if (typeof requestedModelId !== 'string' || !requestedModelId.trim()) {
        throw new Error(
          'semantic.provider.modelId must be a non-empty string.'
        );
      }
      if (provider && requestedModelId !== providerModelId) {
        throw new Error(
          `Semantic provider model mismatch: options requested ${requestedModelId}, provider exposes ${providerModelId}.`
        );
      }
    }
  }
}
