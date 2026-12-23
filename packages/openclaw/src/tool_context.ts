import { KnoloPluginError, type KnoloCaller } from './index.js';

export type KnoloToolContext = {
  memoryAudience?: {
    agentId?: unknown;
    sessionId?: unknown;
  };
  assertInvocationCurrent?: () => void;
  assertMemoryAudienceCurrent?: () => void;
};

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    const errorIsError = (Error as unknown as { isError?: (v: unknown) => boolean }).isError;
    if (typeof errorIsError === 'function') {
      if (errorIsError(value)) return false;
    } else if (
      value instanceof Error ||
      Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag) ||
      Object.prototype.toString.call(value) === '[object Error]'
    ) {
      return false;
    }
    if (WEAK_REF_DEREF) {
      try {
        WEAK_REF_DEREF.call(value);
        return false;
      } catch {
        // not WeakRef
      }
    }
    if (FINALIZATION_REGISTRY_UNREGISTER) {
      try {
        FINALIZATION_REGISTRY_UNREGISTER.call(value, {});
        return false;
      } catch {
        // not FinalizationRegistry
      }
    }
    return true;
  } catch {
    return false;
  }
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
