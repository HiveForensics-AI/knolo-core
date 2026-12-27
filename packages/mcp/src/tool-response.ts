import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import {
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY,
  type McpServer,
} from '@modelcontextprotocol/server';

const MAX_CLIENT_SESSION_ID = 256;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f-\u009f]/;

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
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (CONTROL_CHAR_PATTERN.test(trimmed) || hasLoneSurrogate(trimmed)) {
    return undefined;
  }
  if (trimmed.length <= MAX_CLIENT_SESSION_ID) return trimmed;
  const limit =
    (trimmed.codePointAt(MAX_CLIENT_SESSION_ID - 1) ?? 0) > 0xffff
      ? MAX_CLIENT_SESSION_ID - 1
      : MAX_CLIENT_SESSION_ID;
  const sliced = trimmed.slice(0, limit).trimEnd();
  return sliced.length > 0 ? sliced : undefined;
}

function legacyClientInfo(server: McpServer): unknown {
  const inner =
    server && typeof server === 'object'
      ? (server as { server?: unknown }).server
      : undefined;
  const getClientVersion =
    inner && typeof inner === 'object'
      ? (inner as { getClientVersion?: unknown }).getClientVersion
      : undefined;
  if (typeof getClientVersion !== 'function') return undefined;
  try {
    return (getClientVersion as () => unknown).call(inner);
  } catch {
    return undefined;
  }
}

export function callerFrom(
  server: McpServer,
  agentId: string,
  sessionId?: string,
  envelope?: Readonly<Record<string, unknown>>
): KnoloCaller {
  // Explicit session IDs get the same trim/type/length normalization as
  // client-derived ones; blank or non-string values fall through.
  const pinned = normalizeSessionId(sessionId);
  if (pinned !== undefined) return { agentId, sessionId: pinned };
  // A modern request without clientInfo must not inherit a connection-level name.
  const clientInfo =
    envelope?.[PROTOCOL_VERSION_META_KEY] !== undefined
      ? envelope[CLIENT_INFO_META_KEY]
      : legacyClientInfo(server);
  const name =
    clientInfo &&
    typeof clientInfo === 'object' &&
    !Array.isArray(clientInfo) &&
    Object.prototype.hasOwnProperty.call(clientInfo, 'name')
      ? (clientInfo as { name?: unknown }).name
      : undefined;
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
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
