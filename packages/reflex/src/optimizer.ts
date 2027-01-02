export type ReflexMRSAtomV1 = {
  id: string;
  tokenCost: number;
  contribution: number;
  requires?: string[];
  conflicts?: string[];
};

export type ReflexMRSInteractionV1 = {
  atomIds: [string, string];
  contribution: number;
};

export type ReflexMRSProblemV1 = {
  atoms: ReflexMRSAtomV1[];
  requiredAtomIds?: string[];
  intercept: number;
  successThreshold: number;
  interactions?: ReflexMRSInteractionV1[];
  maxTokenCost?: number;
  maxSearchAtoms?: number;
};

export type ReflexMRSResultV1 = {
  schema: 'knolo.reflex.mrs-result/v1';
  status: 'optimal' | 'infeasible' | 'search_limit';
  selectedAtomIds: string[];
  tokenCost: number | null;
  predictedSuccess: number | null;
  threshold: number;
  enumeratedSubsets: number;
  reason?: string;
};

export type ReflexMRSSubsetV1 = {
  selectedAtomIds: string[];
  tokenCost: number;
  predictedSuccess: number;
};

export type ReflexMRSEnumerationV1 = {
  status: 'complete' | 'search_limit';
  subsets: ReflexMRSSubsetV1[];
  enumeratedSubsets: number;
  reason?: string;
};

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const FN_TO_STRING = Function.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ARRAY_IS_ARRAY = Array.isArray;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const NOOP = (): void => {};
const SENTINEL_OBJ: object = {};

const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

type UtilTypes = {
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isNativeError?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
};

const HOST_UTIL_TYPES: UtilTypes | undefined = (() => {
  try {
    const host = globalThis as {
      process?: { getBuiltinModule?: (id: string) => unknown };
    };
    const mod = host.process?.getBuiltinModule?.('node:util/types') as
      UtilTypes | undefined;
    return mod && typeof mod.isDate === 'function' ? mod : undefined;
  } catch {
    return undefined;
  }
})();

type BrandProbe = [Function | undefined, unknown[]];

const FALLBACK_JS_PROBES: BrandProbe[] = [
  [Date.prototype.valueOf, []],
  [Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get, []],
  [Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get, []],
  [Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get, []],
  [WeakMap.prototype.has, [SENTINEL_OBJ]],
  [WeakSet.prototype.has, [SENTINEL_OBJ]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [ARRAY_BUFFER_BYTE_LENGTH, []],
  [SHARED_ARRAY_BUFFER_BYTE_LENGTH, []],
  [Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get, []],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF((function* () {})()).return, []],
];

const EXTRA_HOST_PROBES: BrandProbe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [SENTINEL_OBJ],
  ],
  [
    typeof DOMException === 'function'
      ? Object.getOwnPropertyDescriptor(DOMException.prototype, 'name')?.get
      : undefined,
    [],
  ],
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()).next, []],
  [OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)).next, []],
  [
    typeof Event === 'function'
      ? Object.getOwnPropertyDescriptor(Event.prototype, 'type')?.get
      : undefined,
    [],
  ],
  [
    typeof ReadableStream === 'function'
      ? Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof WritableStream === 'function'
      ? Object.getOwnPropertyDescriptor(WritableStream.prototype, 'locked')?.get
      : undefined,
    [],
  ],
  [
    typeof TransformStream === 'function'
      ? Object.getOwnPropertyDescriptor(TransformStream.prototype, 'readable')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.DateTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.NumberFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.Collator?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.PluralRules?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.RelativeTimeFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object'
      ? Intl.ListFormat?.prototype?.resolvedOptions
      : undefined,
    [],
  ],
  [
    typeof Intl === 'object' && typeof Intl.Locale === 'function'
      ? Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'baseName')?.get
      : undefined,
    [],
  ],
];

const CLEARED_EXTRA_BRANDS = new WeakSet<object>();

function runProbes(value: object, probes: BrandProbe[]): boolean {
  for (let i = 0; i < probes.length; i += 1) {
    const [method, args] = probes[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this built-in
    }
  }
  return false;
}

function runProbesWithoutStack(value: object, probes: BrandProbe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return runProbes(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return runProbes(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (value === RegExp.prototype) return true;
    if (value instanceof Error) return true;
    if (HAS_OWN(value, Symbol.toStringTag)) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (HOST_UTIL_TYPES) {
    try {
      if (HOST_UTIL_TYPES.isPromise?.(value)) {
        try {
          REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
        } catch {
          // ignore
        }
        return true;
      }
      if (
        HOST_UTIL_TYPES.isNativeError?.(value) ||
        HOST_UTIL_TYPES.isDate?.(value) ||
        HOST_UTIL_TYPES.isRegExp?.(value) ||
        HOST_UTIL_TYPES.isMap?.(value) ||
        HOST_UTIL_TYPES.isSet?.(value) ||
        HOST_UTIL_TYPES.isWeakMap?.(value) ||
        HOST_UTIL_TYPES.isWeakSet?.(value) ||
        HOST_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        HOST_UTIL_TYPES.isArrayBufferView?.(value) ||
        HOST_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        HOST_UTIL_TYPES.isArgumentsObject?.(value) ||
        HOST_UTIL_TYPES.isGeneratorObject?.(value) ||
        HOST_UTIL_TYPES.isMapIterator?.(value) ||
        HOST_UTIL_TYPES.isSetIterator?.(value) ||
        HOST_UTIL_TYPES.isExternal?.(value) ||
        HOST_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        HOST_UTIL_TYPES.isKeyObject?.(value) ||
        HOST_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
    const isProxy = HOST_UTIL_TYPES.isProxy?.(value) === true;
    if (!isProxy && WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value))
      return false;
    if (runProbesWithoutStack(value, EXTRA_HOST_PROBES)) return true;
    if (!isProxy) WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
    return false;
  }
  if (WEAK_SET_HAS.call(CLEARED_EXTRA_BRANDS, value)) return false;
  if (
    runProbesWithoutStack(value, FALLBACK_JS_PROBES) ||
    runProbesWithoutStack(value, EXTRA_HOST_PROBES)
  ) {
    return true;
  }
  WEAK_SET_ADD.call(CLEARED_EXTRA_BRANDS, value);
  return false;
}

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (OBJ_GET_PROTOTYPE_OF(proto) !== null) return false;
    if (HAS_OWN(proto, Symbol.toStringTag)) return false;
    if (Object.keys(proto).length !== 0) return false;
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, 'constructor');
    if (!ctorDesc || typeof ctorDesc.value !== 'function') return false;
    const ctor = ctorDesc.value as Function;
    if (ctor.name !== 'Object') return false;
    if (
      !/^function Object\(\) \{ \[native code\] \}$/.test(
        REFLECT_APPLY(FN_TO_STRING, ctor, [])
      )
    ) {
      return false;
    }
    const protoDesc = Object.getOwnPropertyDescriptor(ctor, 'prototype');
    if (!protoDesc || protoDesc.configurable || protoDesc.value !== proto) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  if (hasBuiltinBrand(value)) return false;
  try {
    let proto: unknown = OBJ_GET_PROTOTYPE_OF(value);
    while (proto !== null && proto !== Object.prototype) {
      if (typeof proto !== 'object') return false;
      if (HAS_OWN(proto, Symbol.toStringTag)) return false;
      if (HAS_OWN(proto, 'constructor')) {
        if (!isCrossRealmObjectPrototype(proto)) return false;
        break;
      }
      if (hasBuiltinBrand(proto)) return false;
      proto = OBJ_GET_PROTOTYPE_OF(proto);
    }
  } catch {
    return false;
  }
  return true;
}

function readOwnProp(
  record: Record<string, unknown>,
  key: string,
  errMsg: string
): { present: boolean; value: unknown } {
  try {
    if (!HAS_OWN(record, key)) return { present: false, value: undefined };
    return { present: true, value: record[key] };
  } catch {
    throw new Error(errMsg);
  }
}

function readDenseArrayLength(arr: unknown[], errMsg: string): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new Error(errMsg);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error(errMsg);
  }
  if (len > 0) {
    let hasEndpoints = false;
    try {
      hasEndpoints =
        HAS_OWN(arr, 0) &&
        HAS_OWN(arr, len - 1) &&
        (len <= 2 || HAS_OWN(arr, len >>> 1));
    } catch {
      throw new Error(errMsg);
    }
    if (!hasEndpoints) {
      throw new Error(errMsg);
    }
  }
  return len;
}

function readDenseElement(
  arr: unknown[],
  index: number,
  errMsg: string
): unknown {
  try {
    if (HAS_OWN(arr, index)) return arr[index];
  } catch {
    throw new Error(errMsg);
  }
  throw new Error(errMsg);
}

function assertUnchangedArrayLength(
  arr: unknown[],
  expectedLen: number,
  errMsg: string
): void {
  let endLen: unknown;
  try {
    endLen = arr.length;
  } catch {
    throw new Error(errMsg);
  }
  if (!Object.is(endLen, expectedLen)) {
    throw new Error(errMsg);
  }
}

type SnappedMRSAtom = {
  id: string;
  tokenCost: number;
  contribution: number;
  requires: string[];
  conflicts: string[];
};

type SnappedMRSInteraction = {
  atomIds: [string, string];
  contribution: number;
};

type SnappedMRSProblem = {
  atoms: SnappedMRSAtom[];
  requiredAtomIds: string[];
  intercept: number;
  successThreshold: number;
  interactions: SnappedMRSInteraction[];
  maxTokenCost: number | undefined;
  maxSearchAtoms: number;
};

type PreparedReflexMRSSearch =
  | {
      status: 'search_limit';
      reason: string;
      successThreshold: number;
    }
  | {
      status: 'ready';
      atomIds: string[];
      subsetCount: number;
      infeasible: boolean;
      forcedIncludeMask: number;
      fixedMask: number;
      constrainedBits: Int32Array;
      constrainedRequires: Int32Array;
      constrainedConflicts: Int32Array;
      useFastTokenCost: boolean;
      atomTokenCosts: Float64Array;
      tokenCostMinShift: number;
      atomTokenCostScaled: bigint[];
      maxTokenCost: number | undefined;
      logitMinShift: number;
      interceptScaled: bigint;
      atomContribScaled: bigint[];
      interactionPairMasks: Int32Array;
      interactionContribScaled: bigint[];
      successThreshold: number;
    };

function prepareReflexMRSSearch(
  problem: ReflexMRSProblemV1
): PreparedReflexMRSSearch {
  const snapped = snapshotReflexMRSProblemV1(problem);
  const maxSearchAtoms = snapped.maxSearchAtoms;
  if (snapped.atoms.length > maxSearchAtoms) {
    return {
      status: 'search_limit',
      reason: `Candidate pool has ${snapped.atoms.length} atoms; exact search limit is ${maxSearchAtoms}.`,
      successThreshold: snapped.successThreshold,
    };
  }

  const atoms = snapped.atoms
    .slice()
    .sort((left, right) => compareBytes(left.id, right.id));

  const atomCount = atoms.length;
  const subsetCount = 2 ** atomCount;
  const atomIds = new Array<string>(atomCount);
  const indexById = new Map<string, number>();
  for (let i = 0; i < atomCount; i += 1) {
    atomIds[i] = atoms[i].id;
    indexById.set(atoms[i].id, i);
  }

  let requiredMask = 0;
  const requiredAtomIds = snapped.requiredAtomIds;
  for (let i = 0; i < requiredAtomIds.length; i += 1) {
    requiredMask |= 1 << indexById.get(requiredAtomIds[i])!;
  }

  const requiresMasks = new Int32Array(atomCount);
  const conflictsMasks = new Int32Array(atomCount);
  for (let i = 0; i < atomCount; i += 1) {
    const atom = atoms[i];
    const requires = atom.requires;
    let reqMask = 0;
    for (let j = 0; j < requires.length; j += 1) {
      reqMask |= 1 << indexById.get(requires[j])!;
    }
    requiresMasks[i] = reqMask;

    const conflicts = atom.conflicts;
    let confMask = 0;
    for (let j = 0; j < conflicts.length; j += 1) {
      confMask |= 1 << indexById.get(conflicts[j])!;
    }
    conflictsMasks[i] = confMask;
  }

  // Propagate forced inclusions (transitive requires of requiredAtomIds) and
  // forced exclusions (atoms that conflict with themselves or forced atoms, or
  // require an excluded atom) without changing subset enumeration order.
  let forcedIncludeMask = requiredMask;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < atomCount; i += 1) {
      if ((forcedIncludeMask & (1 << i)) !== 0) {
        const next = forcedIncludeMask | requiresMasks[i];
        if (next !== forcedIncludeMask) {
          forcedIncludeMask = next;
          changed = true;
        }
      }
    }
  }

  let forcedExcludeMask = 0;
  for (let i = 0; i < atomCount; i += 1) {
    const bit = 1 << i;
    if ((conflictsMasks[i] & (bit | forcedIncludeMask)) !== 0) {
      forcedExcludeMask |= bit;
    }
    if ((forcedIncludeMask & bit) !== 0) {
      forcedExcludeMask |= conflictsMasks[i];
    }
  }
  changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < atomCount; i += 1) {
      const bit = 1 << i;
      if (
        (forcedExcludeMask & bit) === 0 &&
        (requiresMasks[i] & forcedExcludeMask) !== 0
      ) {
        forcedExcludeMask |= bit;
        changed = true;
      }
    }
  }

  const infeasible = (forcedIncludeMask & forcedExcludeMask) !== 0;
  const fixedMask = forcedIncludeMask | forcedExcludeMask;

  // Keep only non-redundant relation checks for free atoms.
  const constrainedBitsList: number[] = [];
  const constrainedRequiresList: number[] = [];
  const constrainedConflictsList: number[] = [];
  for (let i = 0; i < atomCount; i += 1) {
    const bit = 1 << i;
    if ((fixedMask & bit) !== 0) continue;
    const reqMask = requiresMasks[i] & ~forcedIncludeMask;
    const confMask = conflictsMasks[i] & ~forcedExcludeMask;
    if (reqMask !== 0 || confMask !== 0) {
      constrainedBitsList.push(bit);
      constrainedRequiresList.push(reqMask);
      constrainedConflictsList.push(confMask);
    }
  }

  const atomTokenCosts = new Float64Array(atomCount);
  let useFastTokenCost = true;
  let safeTokenTotal = 0;
  let tokenCostMinShift = Number.POSITIVE_INFINITY;
  for (let i = 0; i < atomCount; i += 1) {
    const cost = atoms[i].tokenCost;
    atomTokenCosts[i] = cost;
    if (
      useFastTokenCost &&
      (!Number.isSafeInteger(cost) ||
        safeTokenTotal > Number.MAX_SAFE_INTEGER - cost)
    ) {
      useFastTokenCost = false;
    } else if (useFastTokenCost) {
      safeTokenTotal += cost;
    }
    if (cost !== 0) {
      const shift = finiteExactShift(cost);
      if (shift < tokenCostMinShift) tokenCostMinShift = shift;
    }
  }
  if (!Number.isFinite(tokenCostMinShift)) tokenCostMinShift = 0;
  const atomTokenCostScaled = new Array<bigint>(atomCount);
  if (!useFastTokenCost) {
    for (let i = 0; i < atomCount; i += 1) {
      atomTokenCostScaled[i] = finiteToScaledBigInt(
        atomTokenCosts[i],
        tokenCostMinShift
      );
    }
  }

  const interactions = snapped.interactions;
  const interactionCount = interactions.length;
  const interactionPairMasks = new Int32Array(interactionCount);

  let logitMinShift =
    snapped.intercept !== 0
      ? finiteExactShift(snapped.intercept)
      : Number.POSITIVE_INFINITY;
  for (let i = 0; i < atomCount; i += 1) {
    const c = atoms[i].contribution;
    if (c !== 0) {
      const shift = finiteExactShift(c);
      if (shift < logitMinShift) logitMinShift = shift;
    }
  }
  for (let k = 0; k < interactionCount; k += 1) {
    const interaction = interactions[k];
    interactionPairMasks[k] =
      (1 << indexById.get(interaction.atomIds[0])!) |
      (1 << indexById.get(interaction.atomIds[1])!);
    if (interaction.contribution !== 0) {
      const shift = finiteExactShift(interaction.contribution);
      if (shift < logitMinShift) logitMinShift = shift;
    }
  }
  if (!Number.isFinite(logitMinShift)) logitMinShift = 0;

  const interceptScaled = finiteToScaledBigInt(
    snapped.intercept,
    logitMinShift
  );
  const atomContribScaled = new Array<bigint>(atomCount);
  for (let i = 0; i < atomCount; i += 1) {
    atomContribScaled[i] = finiteToScaledBigInt(
      atoms[i].contribution,
      logitMinShift
    );
  }
  const interactionContribScaled = new Array<bigint>(interactionCount);
  for (let k = 0; k < interactionCount; k += 1) {
    interactionContribScaled[k] = finiteToScaledBigInt(
      interactions[k].contribution,
      logitMinShift
    );
  }

  return {
    status: 'ready',
    atomIds,
    subsetCount,
    infeasible,
    forcedIncludeMask,
    fixedMask,
    constrainedBits: Int32Array.from(constrainedBitsList),
    constrainedRequires: Int32Array.from(constrainedRequiresList),
    constrainedConflicts: Int32Array.from(constrainedConflictsList),
    useFastTokenCost,
    atomTokenCosts,
    tokenCostMinShift,
    atomTokenCostScaled,
    maxTokenCost: snapped.maxTokenCost,
    logitMinShift,
    interceptScaled,
    atomContribScaled,
    interactionPairMasks,
    interactionContribScaled,
    successThreshold: snapped.successThreshold,
  };
}

function maskSatisfiesRelations(
  mask: number,
  constrainedBits: Int32Array,
  constrainedRequires: Int32Array,
  constrainedConflicts: Int32Array
): boolean {
  for (let k = 0; k < constrainedBits.length; k += 1) {
    if ((mask & constrainedBits[k]) === 0) continue;
    const req = constrainedRequires[k];
    if ((mask & req) !== req) return false;
    if ((mask & constrainedConflicts[k]) !== 0) return false;
  }
  return true;
}

function computeMaskTokenCost(
  mask: number,
  useFastTokenCost: boolean,
  atomTokenCosts: Float64Array,
  tokenCostMinShift: number,
  atomTokenCostScaled: bigint[]
): number {
  if (useFastTokenCost) {
    let total = 0;
    let rem = mask;
    while (rem !== 0) {
      const bit = rem & -rem;
      total += atomTokenCosts[31 - Math.clz32(bit)];
      rem ^= bit;
    }
    return total;
  }
  let total = 0n;
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    total += atomTokenCostScaled[31 - Math.clz32(bit)];
    rem ^= bit;
  }
  return exactScaledBigIntToFloat64(total, tokenCostMinShift);
}

function computeMaskPopcount(mask: number): number {
  let count = 0;
  let rem = mask;
  while (rem !== 0) {
    rem &= rem - 1;
    count += 1;
  }
  return count;
}

function computeMaskPredictedSuccess(
  mask: number,
  interceptScaled: bigint,
  atomContribScaled: bigint[],
  interactionPairMasks: Int32Array,
  interactionContribScaled: bigint[],
  logitMinShift: number
): number {
  let total = interceptScaled;
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    total += atomContribScaled[31 - Math.clz32(bit)];
    rem ^= bit;
  }
  for (let k = 0; k < interactionPairMasks.length; k += 1) {
    const pairMask = interactionPairMasks[k];
    if ((mask & pairMask) === pairMask) {
      total += interactionContribScaled[k];
    }
  }
  return sigmoid(exactScaledBigIntToFloat64(total, logitMinShift));
}

function maskToAtomIds(mask: number, atomIds: string[]): string[] {
  const out: string[] = [];
  let rem = mask;
  while (rem !== 0) {
    const bit = rem & -rem;
    out.push(atomIds[31 - Math.clz32(bit)]);
    rem ^= bit;
  }
  return out;
}

function isMaskLexSmaller(candidateMask: number, currentMask: number): boolean {
  const diff = candidateMask ^ currentMask;
  if (diff === 0) return false;
  const lowestDiffBit = diff & -diff;
  return (candidateMask & lowestDiffBit) !== 0;
}

/**
 * Solve the finite surrogate MRS problem exactly by exhaustive enumeration.
 * `optimal` means every subset in the declared candidate pool was searched;
 * larger pools fail closed with `search_limit`.
 */
export function optimizeMinimumReflexSetV1(
  problem: ReflexMRSProblemV1
): ReflexMRSResultV1 {
  const prepared = prepareReflexMRSSearch(problem);
  if (prepared.status === 'search_limit') {
    return {
      schema: 'knolo.reflex.mrs-result/v1',
      status: 'search_limit',
      selectedAtomIds: [],
      tokenCost: null,
      predictedSuccess: null,
      threshold: prepared.successThreshold,
      enumeratedSubsets: 0,
      reason: prepared.reason,
    };
  }

  let bestMask = -1;
  let bestCost = Number.POSITIVE_INFINITY;
  let bestPopcount = Number.POSITIVE_INFINITY;
  let bestPredictedSuccess = 0;

  if (!prepared.infeasible) {
    const {
      subsetCount,
      forcedIncludeMask,
      fixedMask,
      constrainedBits,
      constrainedRequires,
      constrainedConflicts,
      useFastTokenCost,
      atomTokenCosts,
      tokenCostMinShift,
      atomTokenCostScaled,
      maxTokenCost,
      logitMinShift,
      interceptScaled,
      atomContribScaled,
      interactionPairMasks,
      interactionContribScaled,
      successThreshold,
    } = prepared;
    const freeBitsMask = ~fixedMask;

    for (
      let mask = forcedIncludeMask;
      mask < subsetCount;
      mask = (((mask | fixedMask) + 1) & freeBitsMask) | forcedIncludeMask
    ) {
      if (
        !maskSatisfiesRelations(
          mask,
          constrainedBits,
          constrainedRequires,
          constrainedConflicts
        )
      ) {
        continue;
      }
      const tokenCost = computeMaskTokenCost(
        mask,
        useFastTokenCost,
        atomTokenCosts,
        tokenCostMinShift,
        atomTokenCostScaled
      );
      if (maxTokenCost !== undefined && tokenCost > maxTokenCost) continue;
      const popcount = computeMaskPopcount(mask);
      if (bestMask !== -1) {
        if (tokenCost > bestCost) continue;
        if (tokenCost === bestCost) {
          if (popcount > bestPopcount) continue;
          if (popcount === bestPopcount && !isMaskLexSmaller(mask, bestMask)) {
            continue;
          }
        }
      }
      const predictedSuccess = computeMaskPredictedSuccess(
        mask,
        interceptScaled,
        atomContribScaled,
        interactionPairMasks,
        interactionContribScaled,
        logitMinShift
      );
      if (
        !Number.isFinite(predictedSuccess) ||
        predictedSuccess + Number.EPSILON < successThreshold
      ) {
        continue;
      }
      bestMask = mask;
      bestCost = tokenCost;
      bestPopcount = popcount;
      bestPredictedSuccess = predictedSuccess;
    }
  }

  return bestMask !== -1
    ? {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'optimal',
        selectedAtomIds: maskToAtomIds(bestMask, prepared.atomIds),
        tokenCost: bestCost,
        predictedSuccess: bestPredictedSuccess,
        threshold: prepared.successThreshold,
        enumeratedSubsets: prepared.subsetCount,
      }
    : {
        schema: 'knolo.reflex.mrs-result/v1',
        status: 'infeasible',
        selectedAtomIds: [],
        tokenCost: null,
        predictedSuccess: null,
        threshold: prepared.successThreshold,
        enumeratedSubsets: prepared.subsetCount,
        reason: 'No feasible subset in the declared candidate pool.',
      };
}

export function enumerateReflexMRSSubsetsV1(
  problem: ReflexMRSProblemV1
): ReflexMRSEnumerationV1 {
  const prepared = prepareReflexMRSSearch(problem);
  if (prepared.status === 'search_limit') {
    return {
      status: 'search_limit',
      subsets: [],
      enumeratedSubsets: 0,
      reason: prepared.reason,
    };
  }

  const subsets: ReflexMRSSubsetV1[] = [];
  if (!prepared.infeasible) {
    const {
      atomIds,
      subsetCount,
      forcedIncludeMask,
      fixedMask,
      constrainedBits,
      constrainedRequires,
      constrainedConflicts,
      useFastTokenCost,
      atomTokenCosts,
      tokenCostMinShift,
      atomTokenCostScaled,
      maxTokenCost,
      logitMinShift,
      interceptScaled,
      atomContribScaled,
      interactionPairMasks,
      interactionContribScaled,
      successThreshold,
    } = prepared;
    const freeBitsMask = ~fixedMask;

    for (
      let mask = forcedIncludeMask;
      mask < subsetCount;
      mask = (((mask | fixedMask) + 1) & freeBitsMask) | forcedIncludeMask
    ) {
      if (
        !maskSatisfiesRelations(
          mask,
          constrainedBits,
          constrainedRequires,
          constrainedConflicts
        )
      ) {
        continue;
      }
      const tokenCost = computeMaskTokenCost(
        mask,
        useFastTokenCost,
        atomTokenCosts,
        tokenCostMinShift,
        atomTokenCostScaled
      );
      if (maxTokenCost !== undefined && tokenCost > maxTokenCost) continue;
      const predictedSuccess = computeMaskPredictedSuccess(
        mask,
        interceptScaled,
        atomContribScaled,
        interactionPairMasks,
        interactionContribScaled,
        logitMinShift
      );
      if (
        !Number.isFinite(predictedSuccess) ||
        predictedSuccess + Number.EPSILON < successThreshold
      ) {
        continue;
      }
      subsets.push({
        selectedAtomIds: maskToAtomIds(mask, atomIds),
        tokenCost,
        predictedSuccess,
      });
    }
  }
  return {
    status: 'complete',
    subsets,
    enumeratedSubsets: prepared.subsetCount,
  };
}

export function validateReflexMRSProblemV1(problem: ReflexMRSProblemV1): void {
  snapshotReflexMRSProblemV1(problem);
}

function snapshotReflexMRSProblemV1(
  problem: ReflexMRSProblemV1
): SnappedMRSProblem {
  if (!isPlainRecord(problem)) {
    throw new Error('MRS atoms are required.');
  }
  const atomsProp = readOwnProp(problem, 'atoms', 'MRS atoms are required.');
  if (!atomsProp.present || !safeIsArray(atomsProp.value)) {
    throw new Error('MRS atoms are required.');
  }
  const rawAtoms = atomsProp.value;

  const interceptProp = readOwnProp(
    problem,
    'intercept',
    'MRS intercept must be finite.'
  );
  const intercept = interceptProp.present ? interceptProp.value : undefined;
  if (typeof intercept !== 'number' || !Number.isFinite(intercept)) {
    throw new Error('MRS intercept must be finite.');
  }

  const thresholdProp = readOwnProp(
    problem,
    'successThreshold',
    'MRS success threshold must be between 0 and 1.'
  );
  const successThreshold = thresholdProp.present
    ? thresholdProp.value
    : undefined;
  if (
    typeof successThreshold !== 'number' ||
    !Number.isFinite(successThreshold) ||
    !(successThreshold > 0 && successThreshold < 1)
  ) {
    throw new Error('MRS success threshold must be between 0 and 1.');
  }

  const maxSearchProp = readOwnProp(
    problem,
    'maxSearchAtoms',
    'MRS maxSearchAtoms must be an integer between 0 and 30.'
  );
  const rawMaxSearchAtoms = maxSearchProp.present
    ? maxSearchProp.value
    : undefined;
  if (
    rawMaxSearchAtoms !== undefined &&
    (typeof rawMaxSearchAtoms !== 'number' ||
      !Number.isInteger(rawMaxSearchAtoms) ||
      Object.is(rawMaxSearchAtoms, -0) ||
      rawMaxSearchAtoms < 0 ||
      rawMaxSearchAtoms > 30)
  ) {
    throw new Error('MRS maxSearchAtoms must be an integer between 0 and 30.');
  }
  const maxSearchAtoms =
    rawMaxSearchAtoms === undefined ? 20 : rawMaxSearchAtoms;

  const atomsLength = readDenseArrayLength(
    rawAtoms,
    'MRS atoms must not be sparse.'
  );
  const ids = new Set<string>();
  const rawAtomRecords: Array<{
    id: string;
    tokenCost: number;
    contribution: number;
    rawRequires: unknown;
    rawConflicts: unknown;
  }> = [];
  for (let i = 0; i < atomsLength; i += 1) {
    const atom = readDenseElement(rawAtoms, i, 'MRS atoms must not be sparse.');
    if (!isPlainRecord(atom)) throw new Error('MRS atom must be an object.');
    const atomIdProp = readOwnProp(atom, 'id', 'MRS atom IDs must be unique.');
    const atomId = atomIdProp.present ? atomIdProp.value : undefined;
    if (typeof atomId !== 'string' || !atomId.trim() || ids.has(atomId)) {
      throw new Error('MRS atom IDs must be unique.');
    }
    const tokenCostErr = `Invalid token cost for MRS atom: ${atomId}`;
    const tokenCostProp = readOwnProp(atom, 'tokenCost', tokenCostErr);
    const tokenCost = tokenCostProp.present ? tokenCostProp.value : undefined;
    if (
      typeof tokenCost !== 'number' ||
      !Number.isFinite(tokenCost) ||
      tokenCost < 0 ||
      Object.is(tokenCost, -0)
    ) {
      throw new Error(tokenCostErr);
    }
    const contribErr = `Invalid contribution for MRS atom: ${atomId}`;
    const contribProp = readOwnProp(atom, 'contribution', contribErr);
    const contribution = contribProp.present ? contribProp.value : undefined;
    if (typeof contribution !== 'number' || !Number.isFinite(contribution)) {
      throw new Error(contribErr);
    }
    const reqProp = readOwnProp(
      atom,
      'requires',
      'MRS atom requires must be an array.'
    );
    const confProp = readOwnProp(
      atom,
      'conflicts',
      'MRS atom conflicts must be an array.'
    );
    ids.add(atomId);
    rawAtomRecords.push({
      id: atomId,
      tokenCost,
      contribution,
      rawRequires: reqProp.present ? reqProp.value : undefined,
      rawConflicts: confProp.present ? confProp.value : undefined,
    });
  }
  assertUnchangedArrayLength(
    rawAtoms,
    atomsLength,
    'MRS atoms must not be sparse.'
  );

  const reqIdsProp = readOwnProp(
    problem,
    'requiredAtomIds',
    'MRS requiredAtomIds must be an array.'
  );
  const rawRequiredAtomIds = reqIdsProp.present ? reqIdsProp.value : undefined;
  const requiredAtomIds: string[] = [];
  if (rawRequiredAtomIds !== undefined) {
    if (!safeIsArray(rawRequiredAtomIds)) {
      throw new Error('MRS requiredAtomIds must be an array.');
    }
    const reqLen = readDenseArrayLength(
      rawRequiredAtomIds,
      'MRS requiredAtomIds must contain strings.'
    );
    const seenRequired = new Set<string>();
    for (let i = 0; i < reqLen; i += 1) {
      const id = readDenseElement(
        rawRequiredAtomIds,
        i,
        'MRS requiredAtomIds must contain strings.'
      );
      if (typeof id !== 'string') {
        throw new Error('MRS requiredAtomIds must contain strings.');
      }
      if (!ids.has(id)) throw new Error(`MRS required atom is missing: ${id}`);
      if (seenRequired.has(id)) {
        throw new Error(`Duplicate MRS required atom: ${id}`);
      }
      seenRequired.add(id);
      requiredAtomIds.push(id);
    }
    assertUnchangedArrayLength(
      rawRequiredAtomIds,
      reqLen,
      'MRS requiredAtomIds must contain strings.'
    );
  }

  const snappedAtoms: SnappedMRSAtom[] = [];
  for (const record of rawAtomRecords) {
    const snappedLists: { requires: string[]; conflicts: string[] } = {
      requires: [],
      conflicts: [],
    };
    for (const [label, list] of [
      ['requires', record.rawRequires],
      ['conflicts', record.rawConflicts],
    ] as const) {
      if (list === undefined) continue;
      if (!safeIsArray(list)) {
        throw new Error(`MRS atom ${label} must be an array.`);
      }
      const elemErr = `MRS atom ${label} must contain strings.`;
      const listLen = readDenseArrayLength(list, elemErr);
      const seenRelations = new Set<string>();
      for (let i = 0; i < listLen; i += 1) {
        const relation = readDenseElement(list, i, elemErr);
        if (typeof relation !== 'string') {
          throw new Error(elemErr);
        }
        if (!ids.has(relation)) {
          throw new Error(`MRS atom relation is missing: ${relation}`);
        }
        if (seenRelations.has(relation)) {
          throw new Error(`Duplicate MRS atom ${label} entry: ${relation}`);
        }
        seenRelations.add(relation);
        snappedLists[label].push(relation);
      }
      assertUnchangedArrayLength(list, listLen, elemErr);
    }
    snappedAtoms.push({
      id: record.id,
      tokenCost: record.tokenCost,
      contribution: record.contribution,
      requires: snappedLists.requires,
      conflicts: snappedLists.conflicts,
    });
  }

  const interProp = readOwnProp(
    problem,
    'interactions',
    'MRS interactions must be an array.'
  );
  const rawInteractions = interProp.present ? interProp.value : undefined;
  const interactions: SnappedMRSInteraction[] = [];
  if (rawInteractions !== undefined) {
    if (!safeIsArray(rawInteractions)) {
      throw new Error('MRS interactions must be an array.');
    }
    const interLen = readDenseArrayLength(
      rawInteractions,
      'Invalid MRS interaction.'
    );
    const seenPairs = new Set<string>();
    for (let i = 0; i < interLen; i += 1) {
      const interaction = readDenseElement(
        rawInteractions,
        i,
        'Invalid MRS interaction.'
      );
      if (!isPlainRecord(interaction)) {
        throw new Error('Invalid MRS interaction.');
      }
      const pairProp = readOwnProp(
        interaction,
        'atomIds',
        'Invalid MRS interaction.'
      );
      if (!pairProp.present) {
        throw new Error('Invalid MRS interaction.');
      }
      const pair = pairProp.value;
      const contribProp = readOwnProp(
        interaction,
        'contribution',
        'Invalid MRS interaction.'
      );
      const contrib = contribProp.present ? contribProp.value : undefined;
      if (!safeIsArray(pair)) {
        throw new Error('Invalid MRS interaction.');
      }
      const pairLen = readDenseArrayLength(pair, 'Invalid MRS interaction.');
      if (pairLen !== 2) {
        throw new Error('Invalid MRS interaction.');
      }
      const leftId = readDenseElement(pair, 0, 'Invalid MRS interaction.');
      const rightId = readDenseElement(pair, 1, 'Invalid MRS interaction.');
      assertUnchangedArrayLength(pair, 2, 'Invalid MRS interaction.');
      if (
        typeof leftId !== 'string' ||
        typeof rightId !== 'string' ||
        leftId === rightId ||
        !ids.has(leftId) ||
        !ids.has(rightId) ||
        typeof contrib !== 'number' ||
        !Number.isFinite(contrib)
      ) {
        throw new Error('Invalid MRS interaction.');
      }
      const [first, second] =
        compareBytes(leftId, rightId) <= 0
          ? [leftId, rightId]
          : [rightId, leftId];
      const pairKey = `${first.length}:${first}|${second.length}:${second}`;
      if (seenPairs.has(pairKey)) {
        throw new Error('Duplicate MRS interaction pair.');
      }
      seenPairs.add(pairKey);
      interactions.push({ atomIds: [leftId, rightId], contribution: contrib });
    }
    assertUnchangedArrayLength(
      rawInteractions,
      interLen,
      'Invalid MRS interaction.'
    );
  }

  const maxCostProp = readOwnProp(
    problem,
    'maxTokenCost',
    'MRS maxTokenCost must be non-negative and finite.'
  );
  const maxTokenCost = maxCostProp.present ? maxCostProp.value : undefined;
  if (
    maxTokenCost !== undefined &&
    (typeof maxTokenCost !== 'number' ||
      !Number.isFinite(maxTokenCost) ||
      maxTokenCost < 0 ||
      Object.is(maxTokenCost, -0))
  ) {
    throw new Error('MRS maxTokenCost must be non-negative and finite.');
  }

  return {
    atoms: snappedAtoms,
    requiredAtomIds,
    intercept,
    successThreshold,
    interactions,
    maxTokenCost,
    maxSearchAtoms,
  };
}

const FLOAT64_VIEW = new DataView(new ArrayBuffer(8));
const UTF8_ENCODER = new TextEncoder();

function bitLength(value: bigint): number {
  let length = 0;
  let current = value;
  while (current > 0n) {
    if (current >= 0x100000000n) {
      current >>= 32n;
      length += 32;
    } else {
      length += 32 - Math.clz32(Number(current));
      break;
    }
  }
  return length;
}

function finiteExactShift(value: number): number {
  FLOAT64_VIEW.setFloat64(0, value, false);
  const bits = FLOAT64_VIEW.getBigUint64(0, false);
  const biasedExp = Number((bits >> 52n) & 0x7ffn);
  return biasedExp === 0 ? 0 : biasedExp - 1;
}

function finiteToScaledBigInt(value: number, baseShift: number): bigint {
  if (value === 0) return 0n;
  FLOAT64_VIEW.setFloat64(0, value, false);
  const bits = FLOAT64_VIEW.getBigUint64(0, false);
  const biasedExp = Number((bits >> 52n) & 0x7ffn);
  const frac = bits & 0xfffffffffffffn;
  const mantissa = biasedExp === 0 ? frac : 0x10000000000000n | frac;
  const shift = biasedExp === 0 ? 0 : biasedExp - 1;
  const term = mantissa << BigInt(shift - baseShift);
  return bits >> 63n !== 0n ? -term : term;
}

/**
 * Round an exact shifted binary64 sum once to the nearest representable
 * IEEE-754 binary64 number, matching full-precision summation without
 * intermediate overflow or cancellation to Infinity/NaN.
 */
function exactScaledBigIntToFloat64(total: bigint, baseShift: number): number {
  if (total === 0n) return 0;
  const negative = total < 0n;
  const absScaled = negative ? -total : total;
  const scaledLength = bitLength(absScaled);
  const length = scaledLength + baseShift;
  if (length <= 53) {
    const value = Number(absScaled << BigInt(baseShift)) * 2 ** -1074;
    return negative ? -value : value;
  }
  let drop = length - 53;
  let significand: bigint;
  if (scaledLength <= 53) {
    significand = absScaled << BigInt(53 - scaledLength);
  } else {
    const dropScaled = scaledLength - 53;
    const dropBig = BigInt(dropScaled);
    significand = absScaled >> dropBig;
    const remainder = absScaled & ((1n << dropBig) - 1n);
    const half = 1n << BigInt(dropScaled - 1);
    if (remainder > half || (remainder === half && (significand & 1n) === 1n)) {
      significand += 1n;
    }
    if (significand === 0x20000000000000n) {
      significand >>= 1n;
      drop += 1;
    }
  }
  const biasedExp = drop + 1;
  if (biasedExp >= 2047) return negative ? -Infinity : Infinity;
  const packed =
    (negative ? 0x8000000000000000n : 0n) |
    (BigInt(biasedExp) << 52n) |
    (significand & 0xfffffffffffffn);
  FLOAT64_VIEW.setBigUint64(0, packed, false);
  return FLOAT64_VIEW.getFloat64(0, false);
}

function sigmoid(value: number): number {
  return value >= 0
    ? 1 / (1 + Math.exp(-value))
    : Math.exp(value) / (1 + Math.exp(value));
}

function compareBytes(left: string, right: string): number {
  const minLen = Math.min(left.length, right.length);
  for (let index = 0; index < minLen; index += 1) {
    const leftCode = left.charCodeAt(index);
    const rightCode = right.charCodeAt(index);
    if (leftCode >= 0x80 || rightCode >= 0x80) {
      const leftBytes = UTF8_ENCODER.encode(left);
      const rightBytes = UTF8_ENCODER.encode(right);
      const length = Math.min(leftBytes.length, rightBytes.length);
      for (let byteIndex = 0; byteIndex < length; byteIndex += 1) {
        if (leftBytes[byteIndex] !== rightBytes[byteIndex]) {
          return leftBytes[byteIndex] - rightBytes[byteIndex];
        }
      }
      return leftBytes.length - rightBytes.length;
    }
    if (leftCode !== rightCode) return leftCode - rightCode;
  }
  return left.length - right.length;
}
