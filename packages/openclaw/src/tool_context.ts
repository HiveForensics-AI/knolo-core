import { KnoloPluginError, type KnoloCaller } from './index.js';

export type KnoloToolContext = {
  memoryAudience?: {
    agentId?: unknown;
    sessionId?: unknown;
  };
  assertInvocationCurrent?: () => void;
  assertMemoryAudienceCurrent?: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function ownProperty(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

/**
 * A factory receives the host-resolved audience. Deliberately do not fall back
 * to caller-provided tool arguments or a declarative execution context.
 */
export function callerFromToolContext(
  context: KnoloToolContext
): KnoloCaller | undefined {
  if (!isRecord(context)) {
    return undefined;
  }
  const audience = ownProperty(context, 'memoryAudience');
  if (!isRecord(audience)) {
    return undefined;
  }
  const agentId = ownProperty(audience, 'agentId');
  if (typeof agentId !== 'string' || !agentId) {
    return undefined;
  }
  const sessionId = ownProperty(audience, 'sessionId');
  return {
    agentId,
    ...(typeof sessionId === 'string' ? { sessionId } : {}),
  };
}

/**
 * The factory context can become stale while Knolo performs I/O. Check it
 * before the operation and again immediately before its result is released.
 */
export async function executeWithCurrentToolContext<T>(
  context: KnoloToolContext,
  operation: () => Promise<T>
): Promise<T> {
  assertToolContextCurrent(context);
  const result = await operation();
  assertToolContextCurrent(context);
  return result;
}

export function assertToolContextCurrent(context: KnoloToolContext): void {
  if (!isRecord(context)) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const assertInvocationCurrent = ownProperty(
    context,
    'assertInvocationCurrent'
  );
  if (typeof assertInvocationCurrent !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  assertInvocationCurrent.call(context);
  const assertMemoryAudienceCurrent = ownProperty(
    context,
    'assertMemoryAudienceCurrent'
  );
  if (assertMemoryAudienceCurrent !== undefined) {
    if (typeof assertMemoryAudienceCurrent !== 'function') {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        'OpenClaw provided an invalid memory audience authority check.'
      );
    }
    assertMemoryAudienceCurrent.call(context);
  }
}
