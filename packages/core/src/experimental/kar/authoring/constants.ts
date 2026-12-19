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

const CEG_LIMIT_KEYS = Object.freeze(
  Object.keys(CEG_LIMITS)
) as readonly (keyof CegLimits)[];
const hasOwn = Object.prototype.hasOwnProperty;
const objectToString = Object.prototype.toString;
const reflectApply = Reflect.apply;

const dateGetTime = Date.prototype.getTime;
const regExpSourceGet = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const mapHas = Map.prototype.has;
const setHas = Set.prototype.has;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const arrayBufferByteLengthGet = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGet =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const errorIsError =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError(v: unknown): boolean }).isError
    : undefined;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const bigIntValueOf = BigInt.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;

const BUILTIN_NON_RECORD_TAGS = new Set<string>([
  '[object Date]',
  '[object RegExp]',
  '[object Map]',
  '[object Set]',
  '[object WeakMap]',
  '[object WeakSet]',
  '[object Error]',
  '[object Promise]',
  '[object ArrayBuffer]',
  '[object SharedArrayBuffer]',
  '[object Number]',
  '[object String]',
  '[object Boolean]',
  '[object BigInt]',
  '[object Symbol]',
  '[object Arguments]',
]);

function matchesBrand(
  fn: ((...args: never[]) => unknown) | undefined,
  value: object,
  args: unknown[] = []
): boolean {
  if (typeof fn !== 'function') return false;
  try {
    reflectApply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isBuiltInNonRecord(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (errorIsError && errorIsError(value)) return true;
  if (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof Error ||
    value instanceof Promise ||
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer === 'function' &&
      value instanceof SharedArrayBuffer) ||
    value instanceof Number ||
    value instanceof String ||
    value instanceof Boolean ||
    value instanceof BigInt ||
    value instanceof Symbol ||
    matchesBrand(dateGetTime, value) ||
    matchesBrand(regExpSourceGet, value) ||
    matchesBrand(mapHas, value, [undefined]) ||
    matchesBrand(setHas, value, [undefined]) ||
    matchesBrand(weakMapHas, value, [value]) ||
    matchesBrand(weakSetHas, value, [value]) ||
    matchesBrand(arrayBufferByteLengthGet, value) ||
    matchesBrand(sharedArrayBufferByteLengthGet, value) ||
    matchesBrand(numberValueOf, value) ||
    matchesBrand(stringValueOf, value) ||
    matchesBrand(booleanValueOf, value) ||
    matchesBrand(bigIntValueOf, value) ||
    matchesBrand(symbolValueOf, value)
  ) {
    return true;
  }
  const tag = reflectApply(objectToString, value, []);
  return BUILTIN_NON_RECORD_TAGS.has(tag);
}

function readOwnLimitValue(
  record: Record<string, unknown>,
  key: keyof CegLimits
): { found: false } | { found: true; value: unknown } {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    throw new Error(`CEG limit ${key} could not be read.`);
  }
  if (!desc) {
    return { found: false };
  }
  if (reflectApply(hasOwn, desc, ['value'])) {
    return { found: true, value: desc.value };
  }
  const getter = reflectApply(hasOwn, desc, ['get']) ? desc.get : undefined;
  if (typeof getter === 'function') {
    try {
      return { found: true, value: reflectApply(getter, record, []) };
    } catch {
      throw new Error(`CEG limit ${key} could not be read.`);
    }
  }
  return { found: true, value: undefined };
}

export function resolveLimits(override?: Partial<CegLimits>): CegLimits {
  if (override === undefined) return { ...CEG_LIMITS };
  if (override === null || typeof override !== 'object') {
    throw new Error('CEG limits override must be an object.');
  }
  try {
    if (Array.isArray(override) || isBuiltInNonRecord(override)) {
      throw new Error('CEG limits override must be an object.');
    }
  } catch {
    throw new Error('CEG limits override must be an object.');
  }
  const record = override as Record<string, unknown>;
  const resolved: CegLimits = { ...CEG_LIMITS };
  for (const key of CEG_LIMIT_KEYS) {
    const entry = readOwnLimitValue(record, key);
    if (!entry.found) continue;
    const value = entry.value;
    if (value === undefined) continue;
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 1
    ) {
      throw new Error(`CEG limit ${key} must be a positive safe integer.`);
    }
    resolved[key] = value;
  }
  return resolved;
}
