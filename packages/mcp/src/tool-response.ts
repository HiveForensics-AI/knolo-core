import { types } from 'node:util';
import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';

const MAX_CLIENT_SESSION_ID = 256;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f-\u009f]/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = (
  OBJ_GET_PROTO([][Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const STRING_ITER_NEXT = (
  OBJ_GET_PROTO(''[Symbol.iterator]()) as { next?: () => unknown } | null
)?.next;
const REGEXP_ITER_NEXT = (
  OBJ_GET_PROTO('a'.matchAll(/a/g)) as { next?: () => unknown } | null
)?.next;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: object }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: unknown[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [{}]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  try {
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function normalizeSessionId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (CONTROL_CHAR_PATTERN.test(value) || hasLoneSurrogate(value)) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length <= MAX_CLIENT_SESSION_ID) return trimmed;
  const limit =
    (trimmed.codePointAt(MAX_CLIENT_SESSION_ID - 1) ?? 0) > 0xffff
      ? MAX_CLIENT_SESSION_ID - 1
      : MAX_CLIENT_SESSION_ID;
  const sliced = trimmed.slice(0, limit).trimEnd();
  return sliced.length > 0 ? sliced : undefined;
}

export function callerFrom(
  server: McpServer,
  agentId: string,
  sessionId?: string
): KnoloCaller {
  if (
    typeof agentId !== 'string' ||
    agentId.trim().length === 0 ||
    CONTROL_CHAR_PATTERN.test(agentId) ||
    hasLoneSurrogate(agentId)
  ) {
    throw new TypeError('MCP caller agentId must be a valid non-empty string.');
  }
  // Explicit session IDs get the same trim/type/length normalization as
  // client-derived ones; blank or non-string values fall through.
  const pinned = normalizeSessionId(sessionId);
  if (pinned !== undefined) return { agentId, sessionId: pinned };
  let inner: unknown;
  let getClientVersion: unknown;
  try {
    inner =
      server && typeof server === 'object'
        ? (server as { server?: unknown }).server
        : undefined;
    getClientVersion =
      inner && typeof inner === 'object'
        ? (inner as { getClientVersion?: unknown }).getClientVersion
        : undefined;
  } catch {
    return { agentId };
  }
  if (typeof getClientVersion !== 'function') return { agentId };
  let clientInfo: unknown;
  try {
    clientInfo = REFLECT_APPLY(getClientVersion as () => unknown, inner, []);
  } catch {
    return { agentId };
  }
  if (!isPlainRecord(clientInfo)) return { agentId };
  let name: unknown;
  try {
    name = REFLECT_APPLY(HAS_OWN, clientInfo, ['name'])
      ? clientInfo.name
      : undefined;
  } catch {
    return { agentId };
  }
  const clientSession = normalizeSessionId(name);
  if (clientSession === undefined) return { agentId };
  return { agentId, sessionId: clientSession };
}

export function failure(error: unknown) {
  try {
    if (error instanceof KnoloPluginError) {
      const code = error.code;
      const message = error.message;
      if (
        typeof code === 'string' &&
        code.trim().length > 0 &&
        typeof message === 'string'
      ) {
        return {
          isError: true as const,
          content: [{ type: 'text' as const, text: `${code}: ${message}` }],
        };
      }
    }
  } catch {
    // Fall through to safe generic error response.
  }
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: 'IMAGE_UNAVAILABLE: Knolo request failed.',
      },
    ],
  };
}

export function success(value: object) {
  if (!isPlainRecord(value)) {
    throw new TypeError('MCP tool result must be a JSON object.');
  }
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    throw new TypeError('MCP tool result must be JSON-serializable.');
  }
  if (typeof text !== 'string') {
    throw new TypeError('MCP tool result must be JSON-serializable.');
  }
  if (!text.startsWith('{') || !text.endsWith('}')) {
    throw new TypeError('MCP tool result must be a JSON object.');
  }
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: value as Record<string, unknown>,
  };
}
