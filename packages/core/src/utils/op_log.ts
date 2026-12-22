/**
 * Keep one copy of each operation. Hosts that sync more than once send each
 * other operations they already share, and a merged log must not store those
 * again. Only exact copies are dropped. Replay lets the last operation win, so
 * the last copy is the one to keep. An operation that JSON cannot represent is
 * always kept.
 */
export function dropRepeatedOps<T>(ops: T[]): T[] {
  const byContent = new Map<unknown, T>();
  for (const op of ops) {
    const key = contentKey(op) ?? op;
    byContent.delete(key);
    byContent.set(key, op);
  }
  return [...byContent.values()];
}

function contentKey(op: unknown): string | undefined {
  try {
    return JSON.stringify(op, sortObjectKeys);
  } catch {
    return undefined;
  }
}

/** JSON.stringify replacer: key order must not make equal operations differ. */
function sortObjectKeys(_key: string, value: unknown): unknown {
  // JSON writes -0 as 0, and NaN and Infinity as null.
  if (
    typeof value === 'number' &&
    (!Number.isFinite(value) || Object.is(value, -0))
  )
    throw new TypeError('Not a JSON number.');
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, record[key]])
  );
}
