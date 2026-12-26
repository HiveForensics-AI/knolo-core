// src/quality/proximity.ts

const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const MAP_VALUES = Map.prototype.values;

function isRealMap(value: unknown): value is Map<unknown, unknown> {
  if (!value || typeof value !== 'object' || !MAP_SIZE_GETTER) return false;
  try {
    MAP_SIZE_GETTER.call(value);
    return true;
  } catch {
    return false;
  }
}

// Map<termId, positions[]>
export function minCoverSpan(posMap?: Map<number, number[]>): number | null {
  if (!isRealMap(posMap) || MAP_SIZE_GETTER!.call(posMap) === 0) return null;
  const lists: number[][] = [];
  let iter: IterableIterator<unknown>;
  try {
    iter = MAP_VALUES.call(posMap);
  } catch {
    return null;
  }
  for (const arr of iter) {
    if (!Array.isArray(arr)) return null;
    const cleaned: number[] = [];
    for (let i = 0; i < arr.length; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(arr, i)) continue;
      const val = arr[i];
      if (typeof val === 'number' && Number.isFinite(val)) {
        cleaned.push(val);
      }
    }
    if (cleaned.length === 0) return null;
    cleaned.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    lists.push(cleaned);
  }
  const k = lists.length;
  if (k === 1) return 0;

  const idx = new Int32Array(k);
  const heap = new Int32Array(k);
  const head = new Float64Array(k);
  let max = -Infinity;
  for (let i = 0; i < k; i++) {
    const val = lists[i][0];
    heap[i] = i;
    head[i] = val;
    if (val > max) max = val;
  }

  const siftDown = (start: number): void => {
    let pos = start;
    const item = heap[pos];
    const itemVal = head[item];
    while (true) {
      let left = (pos << 1) + 1;
      if (left >= k) break;
      let smallest = left;
      const right = left + 1;
      if (right < k && head[heap[right]] < head[heap[left]]) {
        smallest = right;
      }
      if (itemVal <= head[heap[smallest]]) break;
      heap[pos] = heap[smallest];
      pos = smallest;
    }
    heap[pos] = item;
  };

  for (let i = (k >>> 1) - 1; i >= 0; i--) {
    siftDown(i);
  }

  let best: number | null = null;
  while (true) {
    const minList = heap[0];
    const min = head[minList];
    const span = max - min;
    if (Number.isFinite(span) && (best === null || span < best)) {
      best = span;
      if (best === 0) return 0;
    }

    const nextIdx = idx[minList] + 1;
    const list = lists[minList];
    if (nextIdx >= list.length) return best;
    idx[minList] = nextIdx;
    const nextVal = list[nextIdx];
    head[minList] = nextVal;
    if (nextVal > max) max = nextVal;
    siftDown(0);
  }
}

export function proximityMultiplier(span: number | null, strength = 0.15): number {
  if (
    span === null ||
    !Number.isFinite(span) ||
    span < 0 ||
    !Number.isFinite(strength) ||
    strength < 0
  ) {
    return 1;
  }
  return 1 + strength / (1 + span); // gentle, bounded
}
