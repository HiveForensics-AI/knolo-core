import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';

const MAX_CLIENT_SESSION_ID = 256;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f-\u009f]/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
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
    clientInfo = (getClientVersion as () => unknown).call(inner);
  } catch {
    return { agentId };
  }
  if (!isPlainRecord(clientInfo)) return { agentId };
  let name: unknown;
  try {
    name = Reflect.apply(HAS_OWN, clientInfo, ['name'])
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
  if (
    error instanceof KnoloPluginError &&
    typeof error.code === 'string' &&
    error.code.trim().length > 0 &&
    typeof error.message === 'string'
  ) {
    return {
      isError: true as const,
      content: [
        { type: 'text' as const, text: `${error.code}: ${error.message}` },
      ],
    };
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
  let isArr = false;
  try {
    isArr = Array.isArray(value);
  } catch {
    throw new TypeError('MCP tool result must be a JSON object.');
  }
  if (!value || typeof value !== 'object' || isArr) {
    throw new TypeError('MCP tool result must be a JSON object.');
  }
  const text = JSON.stringify(value);
  if (typeof text !== 'string') {
    throw new TypeError('MCP tool result must be JSON-serializable.');
  }
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: value as Record<string, unknown>,
  };
}
