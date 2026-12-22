/**
 * Tells built-in objects from plain ones by their internal slots, which stay
 * after a caller changes the prototype or sets `Symbol.toStringTag`.
 *
 * A slot probe such as `Map.prototype.size.call(value)` answers "no" by
 * throwing, so a plain object pays for one error per probe. Node, Bun, and Deno
 * give the same answers without errors in `util.types`, about 1000 times
 * faster. The probes stay as the fallback for other hosts.
 */

const HOST_CHECKS = [
  'isAnyArrayBuffer',
  'isBoxedPrimitive',
  'isDate',
  'isMap',
  'isPromise',
  'isRegExp',
  'isSet',
  'isWeakMap',
  'isWeakSet',
] as const;

type Check = (value: unknown) => boolean;

function hostChecks(): Check[] | undefined {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (id: string) => Record<string, Check> | undefined;
      };
    };
    const types = host.process?.getBuiltinModule?.('node:util/types');
    const checks = HOST_CHECKS.map((name) => types?.[name]);
    return checks.every((check) => typeof check === 'function')
      ? (checks as Check[])
      : undefined;
  } catch {
    return undefined;
  }
}

function getter(prototype: object, key: string): (() => unknown) | undefined {
  return Object.getOwnPropertyDescriptor(prototype, key)?.get;
}

const WEAK_KEY = {};
const NOOP = (): void => {};

const PROBES: Array<[Function | undefined, unknown[]]> = [
  [getter(ArrayBuffer.prototype, 'byteLength'), []],
  [
    typeof SharedArrayBuffer === 'function'
      ? getter(SharedArrayBuffer.prototype, 'byteLength')
      : undefined,
    [],
  ],
  [Boolean.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [String.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  [typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined, []],
  [Date.prototype.valueOf, []],
  [getter(Map.prototype, 'size'), []],
  [Promise.prototype.then, [NOOP, NOOP]],
  [getter(RegExp.prototype, 'source'), []],
  [getter(Set.prototype, 'size'), []],
  [WeakMap.prototype.has, [WEAK_KEY]],
  [WeakSet.prototype.has, [WEAK_KEY]],
];

function probeSlots(value: object): boolean {
  for (const [method, args] of PROBES) {
    if (!method) continue;
    try {
      Reflect.apply(method, value, args);
      return true;
    } catch {
      // The value does not have this slot.
    }
  }
  return false;
}

/**
 * Builds the check once, from the host functions present at that moment.
 * Exported for tests. Use `hasBuiltInSlot`.
 */
export function createBuiltInSlotCheck(): (value: object) => boolean {
  const checks = hostChecks();
  if (!checks) return (value) => ArrayBuffer.isView(value) || probeSlots(value);
  return (value) => {
    // The `source` getter also accepts RegExp.prototype.
    if (ArrayBuffer.isView(value) || value === RegExp.prototype) return true;
    for (const check of checks) if (check(value)) return true;
    return false;
  };
}

/**
 * True for a Map, Set, WeakMap, WeakSet, Date, RegExp, Promise, boxed
 * primitive, ArrayBuffer, SharedArrayBuffer, typed array, or DataView, also
 * after its prototype was replaced. Errors are not covered.
 */
export const hasBuiltInSlot = createBuiltInSlotCheck();
