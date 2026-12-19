import { KnoloPluginError, type KnoloCaller } from './index.js';

export type KnoloToolContext = {
  memoryAudience?: {
    agentId?: unknown;
    sessionId?: unknown;
  };
  assertInvocationCurrent?: () => void;
  assertMemoryAudienceCurrent?: () => void;
};

/**
 * A factory receives the host-resolved audience. Deliberately do not fall back
 * to caller-provided tool arguments or a declarative execution context.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function invokeSyncCheck(check: () => unknown, context: object): void {
  const result = check.call(context);
  const then =
    result && (typeof result === 'object' || typeof result === 'function')
      ? (result as { then?: unknown }).then
      : undefined;
  if (typeof then !== 'function') return;
  try {
    then.call(result, undefined, () => {});
  } catch {
    // Ignore throwing custom thenables before failing closed.
  }
  throw new KnoloPluginError(
    'ACCESS_DENIED',
    'OpenClaw authority checks must be synchronous.'
  );
}

export function callerFromToolContext(
  context: KnoloToolContext | null | undefined
): KnoloCaller | undefined {
  if (!isRecord(context)) return undefined;
  const audience = context.memoryAudience;
  if (
    !isRecord(audience) ||
    typeof audience.agentId !== 'string' ||
    !audience.agentId.trim()
  ) {
    return undefined;
  }
  return {
    agentId: audience.agentId,
    ...(typeof audience.sessionId === 'string' && audience.sessionId.trim()
      ? { sessionId: audience.sessionId }
      : {}),
  };
}

/**
 * The factory context can become stale while Knolo performs I/O. Check it
 * before the operation and again immediately before its result is released.
 */
export async function executeWithCurrentToolContext<T>(
  context: KnoloToolContext | null | undefined,
  operation: () => Promise<T>
): Promise<T> {
  assertToolContextCurrent(context);
  const result = await operation();
  assertToolContextCurrent(context);
  return result;
}

export function assertToolContextCurrent(
  context: KnoloToolContext | null | undefined
): void {
  const assertInvocationCurrent = isRecord(context)
    ? context.assertInvocationCurrent
    : undefined;
  if (!isRecord(context) || typeof assertInvocationCurrent !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const assertMemoryAudienceCurrent = context.assertMemoryAudienceCurrent;
  if (
    assertMemoryAudienceCurrent !== undefined &&
    typeof assertMemoryAudienceCurrent !== 'function'
  ) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw provided an invalid memory audience authority check.'
    );
  }
  invokeSyncCheck(assertInvocationCurrent as () => unknown, context);
  if (assertMemoryAudienceCurrent !== undefined) {
    invokeSyncCheck(assertMemoryAudienceCurrent as () => unknown, context);
  }
}
