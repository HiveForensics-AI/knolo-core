import { types as utilTypes } from 'node:util';
import {
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KnoloPluginError,
  type KnoloKiteRequest,
  type KnoloOpenClawService,
} from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { callerFrom, failure, success } from './tool-response.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

type SnapshotResult =
  { ok: true; value: unknown } | { ok: false; reason: 'proto' | 'invalid' };

const OBJECT_PROTO = Object.prototype;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;
const ERROR_IS_ERROR_CANDIDATE = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const ERROR_IS_ERROR =
  typeof ERROR_IS_ERROR_CANDIDATE === 'function'
    ? ERROR_IS_ERROR_CANDIDATE
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const REGEXP_SOURCE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const URL_HREF_GETTER =
  typeof URL === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof URL === 'function' ? [URL.prototype] : []),
  ...(typeof URLSearchParams === 'function' ? [URLSearchParams.prototype] : []),
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  ...(typeof BigInt === 'function' ? [BigInt.prototype] : []),
  Symbol.prototype,
]);

const INTERNAL_SLOT_PROBES: ReadonlyArray<
  ((...args: never[]) => unknown) | undefined
> = [
  DATE_GET_TIME,
  MAP_SIZE_GETTER,
  SET_SIZE_GETTER,
  REGEXP_SOURCE_GETTER,
  ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  URL_HREF_GETTER,
  URL_SEARCH_PARAMS_TO_STRING,
  WEAK_REF_DEREF,
  BOOLEAN_VALUE_OF,
  NUMBER_VALUE_OF,
  STRING_VALUE_OF,
  BIGINT_VALUE_OF,
  SYMBOL_VALUE_OF,
];

function hasBuiltinBrand(value: object): boolean {
  for (const probe of INTERNAL_SLOT_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function hasPlainObjectBrand(value: object): boolean {
  if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) {
    return false;
  }
  if (
    utilTypes.isNativeError(value) ||
    (ERROR_IS_ERROR !== undefined &&
      REFLECT_APPLY(ERROR_IS_ERROR, ERROR_CTOR, [value])) ||
    value instanceof ERROR_CTOR
  ) {
    return false;
  }
  if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
    return false;
  }
  return !hasBuiltinBrand(value);
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== null && BUILTIN_PROTOTYPES.has(proto)) return false;
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    return hasPlainObjectBrand(value);
  } catch {
    return false;
  }
}

function snapshotWithoutProto(root: unknown): SnapshotResult {
  if (typeof root !== 'object' || root === null) {
    return { ok: true, value: root };
  }
  const clones = new Map<object, object>();
  const stack: Array<
    | { kind: 'visit'; source: object; assign: (value: unknown) => void }
    | { kind: 'recheck'; source: object }
  > = [];
  let snappedRoot: unknown = root;
  stack.push({
    kind: 'visit',
    source: root,
    assign: (value) => {
      snappedRoot = value;
    },
  });

  try {
    while (stack.length > 0) {
      const frame = stack.pop()!;
      if (frame.kind === 'recheck') {
        if (REFLECT_APPLY(OBJ_HAS_OWN, frame.source, ['__proto__'])) {
          return { ok: false, reason: 'proto' };
        }
        continue;
      }
      const current = frame.source;
      if (clones.has(current)) {
        frame.assign(clones.get(current));
        continue;
      }
      if (REFLECT_APPLY(OBJ_HAS_OWN, current, ['__proto__'])) {
        return { ok: false, reason: 'proto' };
      }
      if (ARRAY_BUFFER_IS_VIEW(current)) {
        clones.set(current, current);
        frame.assign(current);
        continue;
      }
      if (ARRAY_IS_ARRAY(current)) {
        const copy: unknown[] = [];
        clones.set(current, copy);
        frame.assign(copy);
        const keys = Object.keys(current);
        const originalLength = current.length;
        const children: Array<[string, object]> = [];
        for (const key of keys) {
          if (key === '__proto__') {
            return { ok: false, reason: 'proto' };
          }
          const child = (current as unknown as Record<string, unknown>)[key];
          Object.defineProperty(copy, key, {
            value: child,
            enumerable: true,
            writable: true,
            configurable: true,
          });
          if (typeof child === 'object' && child !== null) {
            children.push([key, child]);
          }
        }
        if (copy.length < originalLength) {
          copy.length = originalLength;
        }
        stack.push({ kind: 'recheck', source: current });
        for (let i = children.length - 1; i >= 0; i -= 1) {
          const [key, child] = children[i];
          stack.push({
            kind: 'visit',
            source: child,
            assign: (value) => {
              Object.defineProperty(copy, key, {
                value,
                enumerable: true,
                writable: true,
                configurable: true,
              });
            },
          });
        }
        continue;
      }
      const proto = OBJ_GET_PROTOTYPE_OF(current);
      if (proto === OBJECT_PROTO || proto === null) {
        if (!hasPlainObjectBrand(current)) {
          return { ok: false, reason: 'invalid' };
        }
        const copy: Record<string, unknown> = {};
        clones.set(current, copy);
        frame.assign(copy);
        const keys = Object.keys(current);
        const children: Array<[string, object]> = [];
        for (const key of keys) {
          if (key === '__proto__') {
            return { ok: false, reason: 'proto' };
          }
          const child = (current as Record<string, unknown>)[key];
          Object.defineProperty(copy, key, {
            value: child,
            enumerable: true,
            writable: true,
            configurable: true,
          });
          if (typeof child === 'object' && child !== null) {
            children.push([key, child]);
          }
        }
        stack.push({ kind: 'recheck', source: current });
        for (let i = children.length - 1; i >= 0; i -= 1) {
          const [key, child] = children[i];
          stack.push({
            kind: 'visit',
            source: child,
            assign: (value) => {
              Object.defineProperty(copy, key, {
                value,
                enumerable: true,
                writable: true,
                configurable: true,
              });
            },
          });
        }
        continue;
      }
      clones.set(current, current);
      frame.assign(current);
      const keys = Object.keys(current);
      const children: object[] = [];
      for (const key of keys) {
        if (key === '__proto__') {
          return { ok: false, reason: 'proto' };
        }
        const child = (current as Record<string, unknown>)[key];
        if (typeof child === 'object' && child !== null) {
          children.push(child);
        }
      }
      stack.push({ kind: 'recheck', source: current });
      for (let i = children.length - 1; i >= 0; i -= 1) {
        stack.push({
          kind: 'visit',
          source: children[i],
          assign: () => {},
        });
      }
    }
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  return { ok: true, value: snappedRoot };
}

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, which would hide tampered fields from KITE validation and hashing.
// Snapshot plain objects and arrays in a single pass so getters are only read once.
const jsonObject = z.preprocess(
  (value, context) => {
    if (typeof value === 'object' && value !== null) {
      let isArray = false;
      try {
        isArray = ARRAY_IS_ARRAY(value);
      } catch {
        context.addIssue({
          code: 'custom',
          message: 'KITE JSON objects must be readable plain objects.',
        });
        return z.NEVER;
      }
      if (!isArray) {
        if (!isPlainObjectRecord(value)) {
          context.addIssue({
            code: 'custom',
            message: 'KITE JSON objects must be plain objects.',
          });
          return z.NEVER;
        }
        const snapped = snapshotWithoutProto(value);
        if (!snapped.ok) {
          context.addIssue({
            code: 'custom',
            message:
              snapped.reason === 'proto'
                ? 'KITE JSON objects must not contain an own __proto__ property.'
                : 'KITE JSON objects must be readable plain objects.',
          });
          return z.NEVER;
        }
        return snapped.value;
      }
    }
    return value;
  },
  z.record(z.string(), z.unknown())
);

// Zod's z.object() silently drops own "__proto__" keys on the top-level tool
// arguments object; reject them explicitly and snapshot top-level own keys once.
function guardTopLevelProto<T extends z.ZodType>(schema: T) {
  return z.preprocess((value, context) => {
    if (typeof value === 'object' && value !== null) {
      try {
        if (ARRAY_IS_ARRAY(value)) {
          return value;
        }
        if (REFLECT_APPLY(OBJ_HAS_OWN, value, ['__proto__'])) {
          context.addIssue({
            code: 'custom',
            message:
              'KITE tool arguments must not contain an own __proto__ property.',
          });
          return z.NEVER;
        }
        if (!isPlainObjectRecord(value)) {
          context.addIssue({
            code: 'custom',
            message: 'KITE tool arguments must be a plain object.',
          });
          return z.NEVER;
        }
        const copy: Record<string, unknown> = {};
        for (const key of Object.keys(value)) {
          if (key === '__proto__') {
            context.addIssue({
              code: 'custom',
              message:
                'KITE tool arguments must not contain an own __proto__ property.',
            });
            return z.NEVER;
          }
          Object.defineProperty(copy, key, {
            value: (value as Record<string, unknown>)[key],
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
        if (REFLECT_APPLY(OBJ_HAS_OWN, value, ['__proto__'])) {
          context.addIssue({
            code: 'custom',
            message:
              'KITE tool arguments must not contain an own __proto__ property.',
          });
          return z.NEVER;
        }
        return copy;
      } catch {
        context.addIssue({
          code: 'custom',
          message: 'KITE tool arguments must be a readable plain object.',
        });
        return z.NEVER;
      }
    }
    return value;
  }, schema);
}

function omitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

function kiteRequest(value: {
  mountId: string;
  contract: Record<string, unknown>;
  rules: Record<string, unknown>;
  completeness?: Record<string, unknown> | null;
  changes?: Record<string, unknown> | null;
  bounds?: Record<string, unknown> | null;
  graph?: Record<string, unknown> | null;
  question?: string | null;
  asOf?: string | null;
}): KnoloKiteRequest {
  return {
    mountId: value.mountId,
    contract: value.contract,
    rules: value.rules,
    ...(omitted(value.completeness)
      ? {}
      : { completeness: value.completeness }),
    ...(omitted(value.changes) ? {} : { changes: value.changes }),
    ...(omitted(value.bounds) ? {} : { bounds: value.bounds }),
    ...(omitted(value.graph) ? {} : { graph: value.graph }),
    ...(omitted(value.question) ? {} : { question: value.question }),
    ...(omitted(value.asOf) ? {} : { asOf: value.asOf }),
  };
}

function ownField(record: object, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? (record as Record<string, unknown>)[key]
    : undefined;
}

const nonBlankString = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, {
    message: 'Value must not be blank.',
  });

export function registerKiteTools(
  server: McpServer,
  options: {
    service: KnoloOpenClawService;
    agentId: string;
    sessionId?: string;
    prepare: () => Promise<void>;
  }
): void {
  if (
    !server ||
    typeof server !== 'object' ||
    typeof server.registerTool !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires an MCP server.'
    );
  }
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration options must be an object.'
    );
  }
  const service = ownField(options, 'service') as KnoloOpenClawService;
  if (
    !service ||
    typeof service !== 'object' ||
    typeof service.evaluateKite !== 'function' ||
    typeof service.verifyKite !== 'function'
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a valid service.'
    );
  }
  const agentId = ownField(options, 'agentId');
  if (typeof agentId !== 'string' || !agentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a non-empty agentId.'
    );
  }
  const sessionId = ownField(options, 'sessionId');
  if (sessionId !== undefined && typeof sessionId !== 'string') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration sessionId must be a string when present.'
    );
  }
  const prepare = ownField(options, 'prepare');
  if (typeof prepare !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'KITE tool registration requires a prepare function.'
    );
  }
  const fields = {
    mountId: nonBlankString,
    contract: jsonObject,
    rules: jsonObject,
    completeness: jsonObject.nullish(),
    changes: jsonObject.nullish(),
    bounds: jsonObject.nullish(),
    graph: jsonObject.nullish(),
    question: nonBlankString.nullish(),
    asOf: nonBlankString.nullish(),
  };

  server.registerTool(
    'knolo_kite_evaluate',
    {
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      inputSchema: guardTopLevelProto(z.object(fields)),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await (prepare as () => Promise<void>)();
        return success(
          await service.evaluateKite(
            kiteRequest(args),
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );

  server.registerTool(
    'knolo_kite_verify',
    {
      description: KNOLO_KITE_VERIFY_DESCRIPTION,
      inputSchema: guardTopLevelProto(
        z.object({ ...fields, certificate: jsonObject })
      ),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await (prepare as () => Promise<void>)();
        return success(
          await service.verifyKite(
            { ...kiteRequest(args), certificate: args.certificate },
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );
}
