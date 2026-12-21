import type { ToolCallV1, ToolResultV1 } from './tools.js';
import type { RouteDecisionV1 } from './router.js';

export type TraceEventV1 =
  | {
      type: 'route.requested';
      ts: string;
      text: string;
      agentCount: number;
    }
  | {
      type: 'route.decided';
      ts: string;
      decision: RouteDecisionV1;
      selectedAgentId: string;
    }
  | { type: 'agent.selected'; ts: string; agentId: string; namespace?: string }
  | {
      type: 'prompt.resolved';
      ts: string;
      agentId: string;
      promptHash?: string;
      patchKeys?: string[];
    }
  | { type: 'tool.requested'; ts: string; agentId: string; call: ToolCallV1 }
  | {
      type: 'tool.executed';
      ts: string;
      agentId: string;
      result: ToolResultV1;
      durationMs?: number;
    }
  | {
      type: 'run.completed';
      ts: string;
      agentId: string;
      status: 'ok' | 'error';
    };

export function nowIso(): string {
  return new Date().toISOString();
}

const VALID_TRACE_EVENT_TYPES = new Set<TraceEventV1['type']>([
  'route.requested',
  'route.decided',
  'agent.selected',
  'prompt.resolved',
  'tool.requested',
  'tool.executed',
  'run.completed',
]);

const MAX_TRACE_PAYLOAD_DEPTH = 32;

const ISO_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

const BRAND_REFLECT_APPLY = Reflect.apply;
const BRAND_GET_PROTO = Object.getPrototypeOf;
const BRAND_OBJ_TO_STRING = Object.prototype.toString;
const BRAND_ERROR_IS_ERROR = (
  Error as unknown as { isError?: (v: unknown) => boolean }
).isError;
const BRAND_STRUCTURED_CLONE =
  typeof structuredClone === 'function' ? structuredClone : undefined;
const BRAND_WEAK_PROBE = {};
const BRAND_NOOP = (): void => {};

type NodeUtilTypesSubset = {
  isNativeError?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypesSubset | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilTypesSubset | undefined;
          binding?: (id: string) => NodeUtilTypesSubset | undefined;
        };
      }
    ).process;
    const builtin = proc?.getBuiltinModule?.('node:util/types');
    if (builtin) return builtin;
    const binding = proc?.binding?.('util');
    if (binding) return binding;
  } catch {
    // Browser / React Native / non-Node host
  }
  return undefined;
})();

const BRAND_REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const BRAND_AB_LEN = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const BRAND_SAB_LEN =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BRAND_URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;

const BRAND_SLOT_METHODS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [Map.prototype.has, [undefined]],
  [Set.prototype.has, [undefined]],
  [WeakMap.prototype.has, [BRAND_WEAK_PROBE]],
  [WeakSet.prototype.has, [BRAND_WEAK_PROBE]],
  [Promise.prototype.then, [BRAND_NOOP, BRAND_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
];

const BRAND_IS_NATIVE_ERROR: ((v: unknown) => boolean) | undefined =
  BRAND_ERROR_IS_ERROR ??
  (NODE_UTIL_TYPES?.isNativeError
    ? (v: unknown) => Boolean(NODE_UTIL_TYPES.isNativeError?.(v))
    : undefined);

function hasErrorIntrinsicBrand(value: object): boolean {
  if (value instanceof Error) return true;
  if (BRAND_IS_NATIVE_ERROR) return BRAND_IS_NATIVE_ERROR(value);
  if (
    BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []) === '[object Error]'
  ) {
    return true;
  }
  if (BRAND_STRUCTURED_CLONE) {
    const descs = Object.getOwnPropertyDescriptors(value);
    let hasAccessor = false;
    for (const k of Reflect.ownKeys(descs)) {
      const d = (descs as Record<PropertyKey, PropertyDescriptor>)[k];
      if (d && (typeof d.get === 'function' || typeof d.set === 'function')) {
        hasAccessor = true;
        break;
      }
    }
    if (!hasAccessor) {
      try {
        if (BRAND_STRUCTURED_CLONE(value) instanceof Error) return true;
      } catch {
        // Uncloneable own property; fall through
      }
    }
  }
  return false;
}

function hasExoticOrBuiltinBrand(value: object): boolean {
  if (
    value === RegExp.prototype ||
    value === Date.prototype ||
    value === Map.prototype ||
    value === Set.prototype ||
    value === WeakMap.prototype ||
    value === WeakSet.prototype ||
    value === Promise.prototype ||
    value === Error.prototype ||
    value === ArrayBuffer.prototype
  ) {
    return true;
  }
  if (hasErrorIntrinsicBrand(value)) return true;
  if (NODE_UTIL_TYPES?.isArgumentsObject?.(value)) return true;
  if (NODE_UTIL_TYPES?.isModuleNamespaceObject?.(value)) return true;
  for (const [fn, args] of BRAND_SLOT_METHODS) {
    try {
      BRAND_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  for (const getter of [
    BRAND_REGEXP_SOURCE,
    BRAND_AB_LEN,
    BRAND_SAB_LEN,
    BRAND_URL_HREF,
  ]) {
    if (!getter) continue;
    try {
      BRAND_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      // Not this built-in slot
    }
  }
  const rawTag = BRAND_REFLECT_APPLY(BRAND_OBJ_TO_STRING, value, []);
  if (rawTag !== '[object Object]') return true;
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = BRAND_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    Reflect.ownKeys(value);
    return !hasExoticOrBuiltinBrand(value);
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    throw new TypeError(
      `Trace event property "${key}" could not be inspected.`
    );
  }
  if (!desc) return undefined;
  if (Object.prototype.hasOwnProperty.call(desc, 'value')) {
    return desc.value;
  }
  if (typeof desc.get === 'function') {
    return Reflect.apply(desc.get, obj, []);
  }
  return undefined;
}

function snapshotTracePayload(
  value: unknown,
  label: string,
  depth: number,
  ancestors: Set<object>
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(
        `Trace event ${label} must not contain non-finite numbers.`
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (
    typeof value === 'bigint' ||
    typeof value === 'symbol' ||
    typeof value === 'function'
  ) {
    throw new TypeError(
      `Trace event ${label} must contain only JSON-compatible values.`
    );
  }
  if (depth > MAX_TRACE_PAYLOAD_DEPTH) {
    throw new RangeError(`Trace event ${label} exceeds maximum nesting depth.`);
  }
  if (isArraySafe(value)) {
    if (ancestors.has(value)) {
      throw new TypeError(
        `Trace event ${label} must not contain circular references.`
      );
    }
    const len = value.length;
    ancestors.add(value);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (
          value.length !== len ||
          !Object.prototype.hasOwnProperty.call(value, i)
        ) {
          throw new Error(
            `Trace event ${label} must not contain sparse or mutating arrays.`
          );
        }
        const elem = ownField(
          value as unknown as Record<string, unknown>,
          String(i)
        );
        if (value.length !== len) {
          throw new Error(
            `Trace event ${label} must not contain sparse or mutating arrays.`
          );
        }
        out.push(snapshotTracePayload(elem, label, depth + 1, ancestors));
      }
      if (value.length !== len) {
        throw new Error(
          `Trace event ${label} must not contain sparse or mutating arrays.`
        );
      }
      return out;
    } finally {
      ancestors.delete(value);
    }
  }
  if (!isPlainObject(value)) {
    throw new Error(`Trace event ${label} must contain only plain objects.`);
  }
  if (ancestors.has(value)) {
    throw new TypeError(
      `Trace event ${label} must not contain circular references.`
    );
  }
  let keys: Array<string | symbol>;
  try {
    keys = Reflect.ownKeys(value);
  } catch {
    throw new TypeError(`Trace event ${label} keys could not be inspected.`);
  }
  ancestors.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (typeof key === 'symbol') {
        throw new TypeError(
          `Trace event ${label} must not contain symbol keys.`
        );
      }
      let desc: PropertyDescriptor | undefined;
      try {
        desc = Object.getOwnPropertyDescriptor(value, key);
      } catch {
        throw new TypeError(
          `Trace event ${label} property "${key}" could not be inspected.`
        );
      }
      if (!desc || !desc.enumerable) continue;
      const propVal = Object.prototype.hasOwnProperty.call(desc, 'value')
        ? desc.value
        : typeof desc.get === 'function'
          ? Reflect.apply(desc.get, value, [])
          : undefined;
      Object.defineProperty(out, key, {
        value: snapshotTracePayload(propVal, label, depth + 1, ancestors),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function formatValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

function isValidIsoTimestamp(ts: string): boolean {
  const match = ISO_TIMESTAMP_RE.exec(ts);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[7] !== undefined) {
    const offHour = Number(match[8]);
    const offMinute = Number(match[9]);
    if (offHour > 23 || offMinute > 59) return false;
  }
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(ts));
}

function readNonEmptyString(obj: Record<string, unknown>, key: string): string {
  const value = ownField(obj, key);
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Trace event ${key} must be a non-empty string.`);
  }
  return value;
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string
): string | undefined {
  const value = ownField(obj, key);
  if (value !== undefined && typeof value !== 'string') {
    throw new Error(`Trace event ${key} must be a string.`);
  }
  return value;
}

function validateAndSnapshotTraceEvent(e: unknown): TraceEventV1 {
  if (!isPlainObject(e)) {
    throw new TypeError('Trace event must be a plain object.');
  }
  const type = ownField(e, 'type');
  if (
    typeof type !== 'string' ||
    !VALID_TRACE_EVENT_TYPES.has(type as TraceEventV1['type'])
  ) {
    throw new Error(
      `Unknown or missing trace event type: ${formatValue(type)}.`
    );
  }
  const ts = ownField(e, 'ts');
  if (typeof ts !== 'string' || !isValidIsoTimestamp(ts)) {
    throw new Error('Trace event ts must be a non-empty ISO timestamp string.');
  }

  switch (type as TraceEventV1['type']) {
    case 'route.requested': {
      const text = ownField(e, 'text');
      if (typeof text !== 'string') {
        throw new Error('Trace event text must be a string.');
      }
      const agentCount = ownField(e, 'agentCount');
      if (
        typeof agentCount !== 'number' ||
        !Number.isSafeInteger(agentCount) ||
        agentCount < 0 ||
        Object.is(agentCount, -0)
      ) {
        throw new Error(
          'Trace event agentCount must be a non-negative safe integer.'
        );
      }
      return { type: 'route.requested', ts, text, agentCount };
    }
    case 'route.decided': {
      const selectedAgentId = readNonEmptyString(e, 'selectedAgentId');
      const decision = ownField(e, 'decision');
      if (!isPlainObject(decision)) {
        throw new Error('Trace event decision must be a plain object.');
      }
      const snappedDecision = snapshotTracePayload(
        decision,
        'decision',
        1,
        new Set<object>()
      ) as RouteDecisionV1;
      return {
        type: 'route.decided',
        ts,
        selectedAgentId,
        decision: snappedDecision,
      };
    }
    case 'agent.selected': {
      const agentId = readNonEmptyString(e, 'agentId');
      const namespace = readOptionalString(e, 'namespace');
      return namespace === undefined
        ? { type: 'agent.selected', ts, agentId }
        : { type: 'agent.selected', ts, agentId, namespace };
    }
    case 'prompt.resolved': {
      const agentId = readNonEmptyString(e, 'agentId');
      const promptHash = readOptionalString(e, 'promptHash');
      const rawPatchKeys = ownField(e, 'patchKeys');
      let patchKeys: string[] | undefined;
      if (rawPatchKeys !== undefined) {
        if (!isArraySafe(rawPatchKeys)) {
          throw new Error('Trace event patchKeys must be an array of strings.');
        }
        const len = rawPatchKeys.length;
        patchKeys = [];
        for (let i = 0; i < len; i += 1) {
          if (
            rawPatchKeys.length !== len ||
            !Object.prototype.hasOwnProperty.call(rawPatchKeys, i)
          ) {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
          const item = ownField(
            rawPatchKeys as unknown as Record<string, unknown>,
            String(i)
          );
          if (rawPatchKeys.length !== len || typeof item !== 'string') {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
          patchKeys.push(item);
        }
        if (rawPatchKeys.length !== len) {
          throw new Error('Trace event patchKeys must be an array of strings.');
        }
      }
      return {
        type: 'prompt.resolved',
        ts,
        agentId,
        ...(promptHash === undefined ? {} : { promptHash }),
        ...(patchKeys === undefined ? {} : { patchKeys }),
      };
    }
    case 'tool.requested': {
      const agentId = readNonEmptyString(e, 'agentId');
      const call = ownField(e, 'call');
      if (!isPlainObject(call)) {
        throw new Error('Trace event call must be a plain object.');
      }
      const snappedCall = snapshotTracePayload(
        call,
        'call',
        1,
        new Set<object>()
      ) as ToolCallV1;
      return {
        type: 'tool.requested',
        ts,
        agentId,
        call: snappedCall,
      };
    }
    case 'tool.executed': {
      const agentId = readNonEmptyString(e, 'agentId');
      const result = ownField(e, 'result');
      if (!isPlainObject(result)) {
        throw new Error('Trace event result must be a plain object.');
      }
      const snappedResult = snapshotTracePayload(
        result,
        'result',
        1,
        new Set<object>()
      ) as ToolResultV1;
      const durationMs = ownField(e, 'durationMs');
      if (
        durationMs !== undefined &&
        (typeof durationMs !== 'number' ||
          !Number.isFinite(durationMs) ||
          durationMs < 0 ||
          Object.is(durationMs, -0))
      ) {
        throw new Error(
          'Trace event durationMs must be a non-negative finite number.'
        );
      }
      return {
        type: 'tool.executed',
        ts,
        agentId,
        result: snappedResult,
        ...(durationMs === undefined ? {} : { durationMs }),
      };
    }
    case 'run.completed': {
      const agentId = readNonEmptyString(e, 'agentId');
      const status = ownField(e, 'status');
      if (status !== 'ok' && status !== 'error') {
        throw new Error('Trace event status must be "ok" or "error".');
      }
      return { type: 'run.completed', ts, agentId, status };
    }
  }
}

export function createTrace(): {
  events: TraceEventV1[];
  push(e: TraceEventV1): void;
} {
  const events: TraceEventV1[] = [];
  return {
    events,
    push(e: TraceEventV1): void {
      events.push(validateAndSnapshotTraceEvent(e));
    },
  };
}
