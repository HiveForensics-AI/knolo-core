// src/quality/proximity.ts
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const MAP_VALUES = Map.prototype.values;
const MAP_ITER_NEXT = Object.getPrototypeOf(new Map().values()).next as (
  this: MapIterator<unknown>
) => IteratorResult<unknown>;

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

// Map<termId, positions[]>
export function minCoverSpan(posMap?: Map<number, number[]>): number | null {
  if (!posMap || typeof posMap !== 'object' || !MAP_SIZE) return null;
  let size: number;
  try {
    size = REFLECT_APPLY(MAP_SIZE, posMap, []) as number;
  } catch {
    return null;
  }
  if (size === 0) return null;

  let iter: MapIterator<unknown>;
  try {
    iter = REFLECT_APPLY(MAP_VALUES, posMap, []) as MapIterator<unknown>;
  } catch {
    return null;
  }

  const lists: number[][] = [];
  for (;;) {
    const step = REFLECT_APPLY(MAP_ITER_NEXT, iter, []);
    if (step.done) break;
    const arr = step.value;
    if (!isArraySafe(arr)) return null;
    const len = arr.length;
    if (
      typeof len !== 'number' ||
      !Number.isSafeInteger(len) ||
      len < 0 ||
      Object.is(len, -0)
    ) {
      return null;
    }
    const cleaned: number[] = [];
    for (let i = 0; i < len; i += 1) {
      if (!REFLECT_APPLY(HAS_OWN, arr, [i])) continue;
      const val = arr[i];
      if (arr.length !== len) return null;
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleaned.push(val);
      }
    }
    if (cleaned.length === 0) return null;
    cleaned.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    lists.push(cleaned);
  }
  if (lists.length === 0) return null;
  const idx = new Array(lists.length).fill(0);

  let best: number | null = null;
  while (true) {
    let min = Infinity;
    let max = -Infinity;
    let minList = 0;
    for (let i = 0; i < lists.length; i++) {
      const val = lists[i][idx[i]];
      if (val === undefined) return best;
      if (val < min) {
        min = val;
        minList = i;
      }
      if (val > max) max = val;
    }
    const span = max - min;
    if (Number.isFinite(span) && (best === null || span < best)) best = span;

    // advance list with current min
    idx[minList]++;
  }
}

export function proximityMultiplier(span: number | null, strength = 0.15): number {
  if (
    span === null ||
    typeof span !== 'number' ||
    !Number.isFinite(span) ||
    span < 0 ||
    Object.is(span, -0) ||
    typeof strength !== 'number' ||
    !Number.isFinite(strength) ||
    strength < 0 ||
    Object.is(strength, -0)
  ) {
    return 1;
  }
  return 1 + strength / (1 + span); // gentle, bounded
}
