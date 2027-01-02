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

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return true;
    }
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
    }
  }
  return false;
}

const MAX_JSON_DEPTH = 64;
const PROTO_MESSAGE =
  'KITE JSON objects must not contain an own __proto__ property.';
const NON_JSON_MESSAGE = 'KITE JSON objects must be plain JSON data.';
const DEPTH_MESSAGE = 'KITE JSON objects must not exceed 64 levels of nesting.';
const TOJSON_MESSAGE =
  'KITE JSON objects must not define a custom toJSON method.';

const objectToString = Object.prototype.toString;
const hasOwnProp = Object.prototype.hasOwnProperty;
const errorConstructor = Error as unknown as {
  isError?: (value: unknown) => boolean;
};
const errorIsError =
  typeof errorConstructor.isError === 'function'
    ? errorConstructor.isError
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(
  Uint8Array.prototype
) as Record<PropertyKey, unknown> | null;
const typedArrayTagGetter = typedArrayPrototype
  ? Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag)
      ?.get
  : undefined;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakProbe = {};
const noop = (): void => {};

function hasInternalSlot(
  fn: ((this: unknown) => unknown) | undefined,
  value: object
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

class KiteJsonIssue extends Error {}

function isExoticOrBuiltin(value: object): boolean {
  try {
    if (errorIsError?.(value)) return true;
    if (
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof WeakMap ||
      value instanceof WeakSet ||
      value instanceof Promise ||
      ArrayBuffer.isView(value) ||
      value instanceof ArrayBuffer ||
      (typeof SharedArrayBuffer !== 'undefined' &&
        value instanceof SharedArrayBuffer)
    ) {
      return true;
    }
    if (typedArrayTagGetter) {
      try {
        if (typedArrayTagGetter.call(value) !== undefined) return true;
      } catch {
        /* not a TypedArray */
      }
    }
    if (
      hasInternalSlot(dataViewByteLengthGetter, value) ||
      hasInternalSlot(arrayBufferByteLengthGetter, value) ||
      hasInternalSlot(sharedArrayBufferByteLengthGetter, value) ||
      hasInternalSlot(mapSizeGetter, value) ||
      hasInternalSlot(setSizeGetter, value) ||
      hasInternalSlot(dateValueOf, value) ||
      hasInternalSlot(regExpSourceGetter, value) ||
      hasInternalSlot(numberValueOf, value) ||
      hasInternalSlot(stringValueOf, value) ||
      hasInternalSlot(booleanValueOf, value) ||
      hasInternalSlot(symbolValueOf, value) ||
      hasInternalSlot(bigIntValueOf, value)
    ) {
      return true;
    }
    try {
      weakMapHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakMap */
    }
    try {
      weakSetHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakSet */
    }
    try {
      promiseThen.call(value, noop, noop);
      return true;
    } catch {
      /* not a Promise */
    }
    if (hasOwnProp.call(value, Symbol.toStringTag)) {
      return true;
    }
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return true;
    }
    return objectToString.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

// Read each attacker-controlled value exactly once into a plain structure of
// own data properties: later reads (service hashing, canonicalization) can no
// longer observe a getter that answers differently or throws, arrays keep
// their holes without a linear index scan, and "__proto__" keys are copied as
// inert data properties for hasOwnProtoKey to reject with its message.
function snapshotJson(
  value: unknown,
  depth: number,
  seen: Set<object>
): unknown {
  if (depth > MAX_JSON_DEPTH) throw new KiteJsonIssue(DEPTH_MESSAGE);
  if (
    value === undefined ||
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new KiteJsonIssue(NON_JSON_MESSAGE);
    return value;
  }
  if (typeof value !== 'object') throw new KiteJsonIssue(NON_JSON_MESSAGE);
  if (seen.has(value)) throw new KiteJsonIssue(NON_JSON_MESSAGE);
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const source = value as unknown as Record<string, unknown>;
      const out: unknown[] = [];
      (out as unknown as { length: number }).length = (
        value as unknown as { length: number }
      ).length;
      for (const key of Object.keys(source)) {
        const item = snapshotJson(source[key], depth + 1, seen);
        if (item !== undefined) {
          Object.defineProperty(out, key, {
            value: item,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      return out;
    }
    if (isExoticOrBuiltin(value)) throw new KiteJsonIssue(NON_JSON_MESSAGE);
    const source = value as Record<string, unknown>;
    const toJsonDesc = Object.getOwnPropertyDescriptor(source, 'toJSON');
    if (
      toJsonDesc &&
      (typeof toJsonDesc.get === 'function' ||
        typeof toJsonDesc.value === 'function')
    ) {
      throw new KiteJsonIssue(TOJSON_MESSAGE);
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      const child = snapshotJson(source[key], depth + 1, seen);
      if (child !== undefined) {
        Object.defineProperty(out, key, {
          value: child,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

// Zod's z.record() silently skips own "__proto__" keys when building its output
// object, which would hide tampered fields from KITE validation and hashing.
const jsonObject = z.preprocess(
  (value, context) => {
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    let snapshot: unknown = undefined;
    try {
      // Non-plain arrays flow to z.record, which rejects them as before.
      if (Array.isArray(value)) return value;
      snapshot = snapshotJson(value, 0, new Set());
    } catch (error) {
      context.addIssue({
        code: 'custom',
        message:
          error instanceof KiteJsonIssue ? error.message : NON_JSON_MESSAGE,
      });
      return z.NEVER;
    }
    if (hasOwnProtoKey(snapshot)) {
      context.addIssue({
        code: 'custom',
        message: PROTO_MESSAGE,
      });
      return z.NEVER;
    }
    return snapshot;
  },
  z.record(z.string(), z.unknown())
);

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
  const completeness = ownField(value, 'completeness');
  const changes = ownField(value, 'changes');
  const bounds = ownField(value, 'bounds');
  const graph = ownField(value, 'graph');
  const question = ownField(value, 'question');
  const asOf = ownField(value, 'asOf');
  return {
    mountId: ownField(value, 'mountId') as string,
    contract: ownField(value, 'contract') as Record<string, unknown>,
    rules: ownField(value, 'rules') as Record<string, unknown>,
    ...(omitted(completeness)
      ? {}
      : { completeness: completeness as Record<string, unknown> }),
    ...(omitted(changes)
      ? {}
      : { changes: changes as Record<string, unknown> }),
    ...(omitted(bounds) ? {} : { bounds: bounds as Record<string, unknown> }),
    ...(omitted(graph) ? {} : { graph: graph as Record<string, unknown> }),
    ...(omitted(question) ? {} : { question: question as string }),
    ...(omitted(asOf) ? {} : { asOf: asOf as string }),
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
      inputSchema: z.object(fields),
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
      inputSchema: z.object({ ...fields, certificate: jsonObject }),
      annotations: readOnly,
    },
    async (args) => {
      try {
        await (prepare as () => Promise<void>)();
        return success(
          await service.verifyKite(
            {
              ...kiteRequest(args),
              certificate: ownField(args, 'certificate') as Record<
                string,
                unknown
              >,
            },
            callerFrom(server, agentId, sessionId)
          )
        );
      } catch (error) {
        return failure(error);
      }
    }
  );
}
