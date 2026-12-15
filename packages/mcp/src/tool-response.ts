import { KnoloPluginError, type KnoloCaller } from '@knolo/tools';
import { type McpServer } from '@modelcontextprotocol/server';

const MAX_CLIENT_SESSION_ID = 256;

export function callerFrom(
  server: McpServer,
  agentId: string,
  sessionId?: string
): KnoloCaller {
  if (sessionId) return { agentId, sessionId };
  const name = server.server.getClientVersion()?.name;
  if (typeof name !== 'string') return { agentId };
  const trimmed = name.trim();
  if (trimmed.length === 0) return { agentId };
  if (trimmed.length <= MAX_CLIENT_SESSION_ID) {
    return { agentId, sessionId: trimmed };
  }
  const limit =
    (trimmed.codePointAt(MAX_CLIENT_SESSION_ID - 1) ?? 0) > 0xffff
      ? MAX_CLIENT_SESSION_ID - 1
      : MAX_CLIENT_SESSION_ID;
  return { agentId, sessionId: trimmed.slice(0, limit) };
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
