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
    return byteLength > 0;
  } catch {
    return false;
  }
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ArrayBuffer.isView(value)
  )
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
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
