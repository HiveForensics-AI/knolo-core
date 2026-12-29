import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';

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

export function callerFrom(
  server: McpServer,
  agentId: string,
  sessionId?: string
): KnoloCaller {
  // Explicit session IDs get the same trim/type/length normalization as
  // client-derived ones; blank or non-string values fall through.
  const pinned = normalizeSessionId(sessionId);
  if (pinned !== undefined) return { agentId, sessionId: pinned };
  let name: unknown;
  try {
    const inner =
      server && typeof server === 'object'
        ? (server as { server?: unknown }).server
        : undefined;
    const getClientVersion =
      inner && typeof inner === 'object'
        ? (inner as { getClientVersion?: unknown }).getClientVersion
        : undefined;
    if (typeof getClientVersion !== 'function') return { agentId };
    const clientInfo = (getClientVersion as () => unknown).call(inner);
    name =
      clientInfo &&
      typeof clientInfo === 'object' &&
      !Array.isArray(clientInfo) &&
      Object.prototype.hasOwnProperty.call(clientInfo, 'name')
        ? (clientInfo as { name?: unknown }).name
        : undefined;
  } catch {
    return { agentId };
  }
  const clientSession = normalizeSessionId(name);
  if (clientSession === undefined) return { agentId };
  return { agentId, sessionId: clientSession };
}

export function failure(error: unknown) {
  if (error instanceof KnoloPluginError) {
    let rawCode: unknown;
    let rawMessage: unknown;
    try {
      rawCode = error.code;
      rawMessage = error.message;
    } catch {
      rawCode = undefined;
      rawMessage = undefined;
    }
    if (typeof rawCode === 'string' && typeof rawMessage === 'string') {
      const code = rawCode.trim();
      if (
        code.length > 0 &&
        !CONTROL_CHAR_PATTERN.test(code) &&
        !hasLoneSurrogate(code)
      ) {
        return {
          isError: true as const,
          content: [{ type: 'text' as const, text: `${code}: ${rawMessage}` }],
        };
      }
    }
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
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError('MCP tool result must be a JSON object.');
  }
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: parsed as Record<string, unknown>,
  };
}
