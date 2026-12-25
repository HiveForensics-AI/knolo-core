/**
 * Tells built-in objects from plain ones by their internal slots, which stay
 * after a caller changes the prototype or sets `Symbol.toStringTag`.
 *
 * A slot probe such as `Map.prototype.size.call(value)` answers "no" by
 * throwing, so a plain object pays for one error per probe. Node, Bun, and Deno
 * give the same answers without errors in `util.types`, about 1000 times
 * faster. The probes stay as the fallback for other hosts, and for WeakRef and
 * FinalizationRegistry, which `util.types` does not know.
 */

import { PROMISE_THEN } from './promise_then.js';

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

const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_KEY = {};
const NOOP = (): void => {};

type Probe = [Function | undefined, unknown[]];

const PROBES: Probe[] = [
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
  [PROMISE_THEN, [NOOP, NOOP]],
  [getter(RegExp.prototype, 'source'), []],
  [getter(Set.prototype, 'size'), []],
  [WeakMap.prototype.has, [WEAK_KEY]],
  [WEAK_SET_HAS, [WEAK_KEY]],
];

const PROBES_FOR_EVERY_HOST: Probe[] = [
  [typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined, []],
  [
    typeof FinalizationRegistry === 'function'
      ? FinalizationRegistry.prototype.unregister
      : undefined,
    [WEAK_KEY],
  ],
];

function hasProbedSlot(value: object, probes: Probe[]): boolean {
  for (const [method, args] of probes) {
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
 * V8 spends most of a failed probe on a stack trace that nobody reads, so turn
 * traces off for these synchronous calls. A read-only limit stays as it is.
 */
function probeSlots(value: object, probes: Probe[]): boolean {
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  if (!limit?.writable) return hasProbedSlot(value, probes);
  const target = Error as { stackTraceLimit?: unknown };
  target.stackTraceLimit = 0;
  try {
    return hasProbedSlot(value, probes);
  } finally {
    target.stackTraceLimit = limit.value;
  }
}

/**
 * Builds the check once, from the host functions present at that moment.
 * Exported for tests. Use `hasBuiltInSlot`.
 */
export function createBuiltInSlotCheck(): (value: object) => boolean {
  const checks = hostChecks() ?? [];
  const probes = checks.length
    ? PROBES_FOR_EVERY_HOST
    : [...PROBES, ...PROBES_FOR_EVERY_HOST];
  // An object never gains one of these slots, so a "no" holds for its lifetime.
  const cleared = new WeakSet<object>();
  return (value) => {
    if (WEAK_SET_HAS.call(cleared, value)) return false;
    // The `source` getter also accepts RegExp.prototype.
    if (ArrayBuffer.isView(value) || value === RegExp.prototype) return true;
    if (checks.some((check) => check(value))) {
      // The Promise probe also handles a rejection. Without it, a rejected
      // Promise passed by mistake would end the process, not just this call.
      probeSlots(value, PROBES);
      return true;
    }
    if (probeSlots(value, probes)) return true;
    WEAK_SET_ADD.call(cleared, value);
    return false;
  };
}

/**
 * True for a Map, Set, WeakMap, WeakSet, WeakRef, FinalizationRegistry, Date,
 * RegExp, Promise, boxed primitive, ArrayBuffer, SharedArrayBuffer, typed
 * array, or DataView, also after its prototype was replaced. Errors are not
 * covered.
 */
export const hasBuiltInSlot = createBuiltInSlotCheck();
