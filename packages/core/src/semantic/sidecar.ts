import type { Pack } from '../pack.runtime.js';
import type { SemanticSidecar } from './types.js';

export function createPackFingerprint(
  pack: Pick<Pack, 'blocks' | 'docIds' | 'meta'>
): string {
  let hash = 2166136261;
  const parts = [
    String(pack.meta?.version ?? 0),
    ...(pack.docIds ?? []),
    ...pack.blocks,
  ];
  for (const part of parts) {
    const text = String(part ?? '');
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function serializeSidecar(sidecar: SemanticSidecar): string {
  return `${JSON.stringify(sidecar, null, 2)}\n`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOwn(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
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
  if (!Array.isArray(rawBlocks)) {
    throw new Error('Invalid semantic sidecar: blocks must be an array.');
  }
  const seenIds = new Set<number>();
  const blocks: Array<{ blockId: number; vector: number[] }> = [];
  for (let i = 0; i < rawBlocks.length; i += 1) {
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
    if (!Array.isArray(rawVector) || rawVector.length !== dimension) {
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
  if (typeof input.modelId !== 'string' || !input.modelId.trim()) {
    throw new Error(
      'Invalid semantic sidecar validation input: modelId must be a non-empty string.'
    );
  }
  const sidecar = validateSidecarObject(input.sidecar);
  const expectedFingerprint = createPackFingerprint(input.pack);
  if (sidecar.packFingerprint !== expectedFingerprint) {
    throw new Error(
      `Semantic sidecar pack fingerprint mismatch: expected ${expectedFingerprint}, got ${sidecar.packFingerprint}. Regenerate the sidecar for this pack.`
    );
  }
  if (sidecar.modelId !== input.modelId) {
    throw new Error(
      `Semantic model mismatch: sidecar model is ${sidecar.modelId}, but query provider is ${input.modelId}. Use the same embedding model or regenerate the sidecar.`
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
