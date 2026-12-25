import { KnoloPluginError, type KnoloCaller } from './index.js';

export type KnoloToolContext = {
  memoryAudience?: {
    agentId?: unknown;
    sessionId?: unknown;
  };
  assertInvocationCurrent?: () => void;
  assertMemoryAudienceCurrent?: () => void;
};

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string): unknown {
  return hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * A factory receives the host-resolved audience. Deliberately do not fall back
 * to caller-provided tool arguments or a declarative execution context.
 */
export function callerFromToolContext(
  context: KnoloToolContext
): KnoloCaller | undefined {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    return undefined;
  }
  const audience = ownField(context, 'memoryAudience');
  if (!isPlainRecord(audience)) {
    return undefined;
  }
  const agentId = ownField(audience, 'agentId');
  if (typeof agentId !== 'string' || !agentId.trim()) {
    return undefined;
  }
  const sessionId = ownField(audience, 'sessionId');
  return {
    agentId,
    ...(typeof sessionId === 'string' && sessionId.length > 0
      ? { sessionId }
      : {}),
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
  if (typeof operation !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw tool operation must be a function.'
    );
  }
  assertToolContextCurrent(context);
  const result = await operation();
  assertToolContextCurrent(context);
  return result;
}

export function assertToolContextCurrent(context: KnoloToolContext): void {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  const assertInvocationCurrent = ownField(context, 'assertInvocationCurrent');
  if (typeof assertInvocationCurrent !== 'function') {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'OpenClaw did not provide current invocation authority.'
    );
  }
  Reflect.apply(assertInvocationCurrent, context, []);
  const assertMemoryAudienceCurrent = ownField(
    context,
    'assertMemoryAudienceCurrent'
  );
  if (assertMemoryAudienceCurrent !== undefined) {
    if (typeof assertMemoryAudienceCurrent !== 'function') {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        'OpenClaw memory audience authority hook is invalid.'
      );
    }
    Reflect.apply(assertMemoryAudienceCurrent, context, []);
  }
}
