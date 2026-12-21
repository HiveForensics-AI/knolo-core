import type { EmbeddingProvider, SemanticQueryOptions } from './types.js';

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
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

  const hasEmbedding =
    hasOwn(options, 'queryEmbedding') && options.queryEmbedding !== undefined;
  if (hasEmbedding) {
    if (
      !(options.queryEmbedding instanceof Float32Array) ||
      options.queryEmbedding.length === 0
    ) {
      throw new Error(
        'semantic.queryEmbedding must be a non-empty Float32Array.'
      );
    }
    for (let i = 0; i < options.queryEmbedding.length; i += 1) {
      if (!Number.isFinite(options.queryEmbedding[i])) {
        throw new Error(
          'semantic.queryEmbedding must contain only finite numbers.'
        );
      }
    }
  }

  if (!provider && !hasEmbedding) {
    throw new Error(
      'semantic.enabled=true requires either semantic.queryEmbedding or an EmbeddingProvider.'
    );
  }

  if (provider !== undefined) {
    if (
      typeof provider !== 'object' ||
      provider === null ||
      Array.isArray(provider) ||
      typeof provider.modelId !== 'string' ||
      !provider.modelId.trim()
    ) {
      throw new Error(
        'Semantic EmbeddingProvider must expose a non-empty string modelId.'
      );
    }
    if (
      typeof provider.embedQuery !== 'function' ||
      typeof provider.embedTexts !== 'function'
    ) {
      throw new Error(
        'Semantic EmbeddingProvider must implement embedQuery and embedTexts.'
      );
    }
  }

  if (hasOwn(options, 'provider') && options.provider !== undefined) {
    if (!isPlainRecord(options.provider)) {
      throw new Error('semantic.provider must be a plain object.');
    }
    if (
      hasOwn(options.provider, 'type') &&
      options.provider.type !== undefined &&
      options.provider.type !== 'ollama'
    ) {
      throw new Error(
        `Unsupported semantic.provider.type: ${String(options.provider.type)}.`
      );
    }
    const requestedModelId = hasOwn(options.provider, 'modelId')
      ? options.provider.modelId
      : undefined;
    if (typeof requestedModelId !== 'string' || !requestedModelId.trim()) {
      throw new Error('semantic.provider.modelId must be a non-empty string.');
    }
    if (provider && requestedModelId !== provider.modelId) {
      throw new Error(
        `Semantic provider model mismatch: options requested ${requestedModelId}, provider exposes ${provider.modelId}.`
      );
    }
  }
}
