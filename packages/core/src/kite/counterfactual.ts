import { KiteError } from './errors.js';
import type { KiteChange } from './types.js';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function assertCount(value: number, path: string): void {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Count must be a non-negative safe integer.',
      path
    );
  }
}

export function subsetCount(changeCount: number, maxChanges: number): number {
  assertCount(changeCount, 'changes');
  assertCount(maxChanges, 'bounds.maxCounterfactualChanges');
  const limit = Math.min(maxChanges, changeCount);
  let total = 0n;
  for (let size = 0; size <= limit; size += 1) {
    total += binomial(changeCount, size);
    if (total > MAX_SAFE_BIGINT) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        'Variant count is outside the safe integer range.',
        'bounds.maxVariants'
      );
    }
  }
  return Number(total);
}

export function combinations<T>(items: readonly T[], size: number): T[][] {
  assertCount(size, 'bounds.maxCounterfactualChanges');
  if (size === 0) return [[]];
  if (size > items.length) return [];
  const found: T[][] = [];
  const current: T[] = [];
  function walk(start: number): void {
    if (current.length === size) {
      found.push([...current]);
      return;
    }
    for (let index = start; index < items.length; index += 1) {
      current.push(items[index]);
      walk(index + 1);
      current.pop();
    }
  }
  walk(0);
  return found;
}

export function applyChanges(
  base: ReadonlyMap<string, boolean>,
  changes: readonly KiteChange[]
): Map<string, boolean> {
  const next = new Map(base);
  for (const change of changes) {
    next.set(change.obligationId, change.kind !== 'retract');
  }
  return next;
}

function binomial(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  const r = Math.min(k, n - k);
  let result = 1n;
  for (let index = 1; index <= r; index += 1) {
    result = (result * BigInt(n - r + index)) / BigInt(index);
  }
  return result;
}
