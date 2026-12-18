import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';

const MAX_CLIENT_SESSION_ID = 256;

function normalizeSessionId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;
  if (trimmed.length <= MAX_CLIENT_SESSION_ID) return trimmed;
  const limit =
    (trimmed.codePointAt(MAX_CLIENT_SESSION_ID - 1) ?? 0) > 0xffff
      ? MAX_CLIENT_SESSION_ID - 1
      : MAX_CLIENT_SESSION_ID;
  return trimmed.slice(0, limit);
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
  const name = server?.server?.getClientVersion?.()?.name;
  const clientSession = normalizeSessionId(name);
  if (clientSession === undefined) return { agentId };
  return { agentId, sessionId: clientSession };
}

export function failure(error: unknown) {
  if (error instanceof KnoloPluginError) {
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
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value) }],
    structuredContent: value as Record<string, unknown>,
  };
}
