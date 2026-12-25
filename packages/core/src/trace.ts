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

const ISO_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

const MAX_TRACE_PAYLOAD_DEPTH = 32;

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

function isUint8ArrayValue(value: object): boolean {
  if (!ArrayBuffer.isView(value)) return false;
  if (!EXOTIC_TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return (
      EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) === 'Uint8Array'
    );
  } catch {
    return false;
  }
}

function cloneUint8Array(value: object, label: string): Uint8Array {
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (EXOTIC_REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (EXOTIC_REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true) {
          throw new Error(
            `Trace event ${label} contains a detached Uint8Array.`
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('detached')) throw err;
        // SharedArrayBuffer does not expose detached.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (EXOTIC_REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (EXOTIC_REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number)
      : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength).slice();
  } catch {
    throw new Error(`Trace event ${label} contains a detached Uint8Array.`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function defineOwnData(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function snapshotNestedValue(
  value: unknown,
  label: string,
  seen: Set<object>,
  depth: number
): unknown {
  if (depth > MAX_TRACE_PAYLOAD_DEPTH) {
    throw new Error(`Trace event ${label} exceeds maximum nesting depth.`);
  }
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    throw new Error(
      `Trace event ${label} must not contain circular references.`
    );
  }
  let isArr: boolean;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new Error(`Trace event ${label} could not be inspected.`);
  }
  if (isArr) {
    const arr = value as unknown[];
    let len: number;
    try {
      len = arr.length;
    } catch {
      throw new Error(`Trace event ${label} array length could not be read.`);
    }
    if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
      throw new Error(`Trace event ${label} contains an invalid array length.`);
    }
    seen.add(arr);
    try {
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(arr, i)) {
          throw new Error(
            `Trace event ${label} must not contain sparse arrays.`
          );
        }
        const item = arr[i];
        if (arr.length !== len) {
          throw new Error(
            `Trace event ${label} array mutated during snapshot.`
          );
        }
        out.push(snapshotNestedValue(item, label, seen, depth + 1));
      }
      return out;
    } finally {
      seen.delete(arr);
    }
  }
  if (isUint8ArrayValue(value)) {
    return cloneUint8Array(value, label);
  }
  if (!isPlainObject(value)) {
    return value;
  }
  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      defineOwnData(
        out,
        key,
        snapshotNestedValue(value[key], label, seen, depth + 1)
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function snapshotPlainPayload(
  value: unknown,
  label: string
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new Error(`Trace event ${label} must be a plain object.`);
  }
  return snapshotNestedValue(value, label, new Set(), 0) as Record<
    string,
    unknown
  >;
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
  // Date.UTC maps years 0000-0099 to 1900-1999; set the full date on an
  // existing epoch date so early ISO years keep their real calendar date.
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
      const decision = snapshotPlainPayload(
        ownField(e, 'decision'),
        'decision'
      );
      return {
        type: 'route.decided',
        ts,
        selectedAgentId,
        decision: decision as unknown as RouteDecisionV1,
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
        let len: number;
        try {
          if (!Array.isArray(rawPatchKeys)) {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
          len = rawPatchKeys.length;
        } catch {
          throw new Error('Trace event patchKeys must be an array of strings.');
        }
        if (
          typeof len !== 'number' ||
          !Number.isSafeInteger(len) ||
          len < 0 ||
          Object.is(len, -0)
        ) {
          throw new Error('Trace event patchKeys must be an array of strings.');
        }
        patchKeys = [];
        for (let i = 0; i < len; i += 1) {
          let item: unknown;
          try {
            if (
              rawPatchKeys.length !== len ||
              !Object.prototype.hasOwnProperty.call(rawPatchKeys, i)
            ) {
              throw new Error(
                'Trace event patchKeys must be an array of strings.'
              );
            }
            item = rawPatchKeys[i];
            if (rawPatchKeys.length !== len) {
              throw new Error(
                'Trace event patchKeys must be an array of strings.'
              );
            }
          } catch {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
          if (typeof item !== 'string') {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
          patchKeys.push(item);
        }
        try {
          if (rawPatchKeys.length !== len) {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
        } catch {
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
      const call = snapshotPlainPayload(ownField(e, 'call'), 'call');
      return {
        type: 'tool.requested',
        ts,
        agentId,
        call: call as unknown as ToolCallV1,
      };
    }
    case 'tool.executed': {
      const agentId = readNonEmptyString(e, 'agentId');
      const result = snapshotPlainPayload(ownField(e, 'result'), 'result');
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
        result: result as unknown as ToolResultV1,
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
