/**
 * Frozen CEG authoring contract `ceg-source-1`.
 * This is not a KAR semantics version. KAR remains `kar-1-research-1`.
 */

export const CEG_SOURCE_VERSION = 'ceg-source-1' as const;
export const CEG_BUILD_FORMAT = 'ceg-build-1' as const;
export const CEG_IMPORT_MAP_FORMAT = 'ceg-import-map-1' as const;
export const KAR_DISTRIBUTION_FORMAT = 'kar-distribution-1' as const;
export const CEG_COMPILER_ID = 'knolo-ceg-compiler' as const;
export const CEG_COMPILER_PRODUCER = 'knolo-ceg-compiler/source-v1' as const;

/** Domain strings inside compiler identity digests. */
export const CEG_NODE_DOMAIN = 'ceg-node-v1' as const;
export const CEG_RELATION_DOMAIN = 'ceg-relation-v1' as const;
export const CEG_BINDING_DOMAIN = 'ceg-binding-v1' as const;

export type CegLimits = {
  maxSourceBytes: number;
  maxConcepts: number;
  maxRelations: number;
  maxBindings: number;
  maxRequirementsPerBinding: number;
  maxIdentifierLength: number;
  maxRelationNameLength: number;
  maxLabelLength: number;
  maxDepth: number;
  maxLines: number;
};

export const CEG_LIMITS: Readonly<CegLimits> = Object.freeze({
  maxSourceBytes: 32 * 1024 * 1024,
  maxConcepts: 200_000,
  maxRelations: 400_000,
  maxBindings: 400_000,
  maxRequirementsPerBinding: 64,
  maxIdentifierLength: 512,
  maxRelationNameLength: 256,
  maxLabelLength: 2_000,
  maxDepth: 32,
  maxLines: 2_000_000,
});

function isBuiltInNonRecord(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean
  );
}

export function resolveLimits(override?: Partial<CegLimits>): CegLimits {
  if (override === undefined) return { ...CEG_LIMITS };
  try {
    if (
      override === null ||
      typeof override !== 'object' ||
      Array.isArray(override) ||
      isBuiltInNonRecord(override)
    ) {
      throw new Error('CEG limits override must be an object.');
    }
  } catch {
    throw new Error('CEG limits override must be an object.');
  }
  const record = override as Record<string, unknown>;
  let ownKeys: Array<string | symbol>;
  try {
    const proto = Object.getPrototypeOf(record);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (
        grandProto !== null ||
        Object.prototype.hasOwnProperty.call(proto, Symbol.toStringTag)
      ) {
        throw new Error('CEG limits override must be an object.');
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(record, Symbol.toStringTag) ||
      Object.prototype.toString.call(record) !== '[object Object]'
    ) {
      throw new Error('CEG limits override must be an object.');
    }
    ownKeys = Reflect.ownKeys(record);
  } catch {
    throw new Error('CEG limits override must be an object.');
  }
  const resolved: CegLimits = { ...CEG_LIMITS };
  for (const key of ownKeys) {
    if (typeof key === 'symbol') {
      throw new Error('CEG limits override must not contain symbol keys.');
    }
    if (!Object.prototype.hasOwnProperty.call(CEG_LIMITS, key)) {
      throw new Error(`Unknown CEG limit "${key}".`);
    }
    let value: unknown;
    try {
      value = record[key];
    } catch {
      throw new Error(`CEG limit ${key} could not be read.`);
    }
    if (value === undefined) continue;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      Object.is(value, -0) ||
      value < 1
    ) {
      throw new Error(`CEG limit ${key} must be a positive safe integer.`);
    }
    resolved[key as keyof CegLimits] = value;
  }
  return resolved;
}
