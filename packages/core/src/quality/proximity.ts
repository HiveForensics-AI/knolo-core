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
    // Skip heap setup for narrow queries and one-step windows.
    if (lists.length >= 16) {
      if (idx[minList] === lists[minList].length) return best;
      return minCoverSpanWide(lists, idx, best);
    }
  }
}

// Each list is sorted and nonempty. Only the minimum advances, so the
// maximum never decreases. Restore heap order along one path per step.
function minCoverSpanWide(
  lists: number[][],
  idx: number[],
  best: number | null
): number | null {
  const heap = lists.map((positions, i) => ({
    positions,
    index: idx[i],
    value: positions[idx[i]],
  }));
  let max = -Infinity;
  for (const head of heap) max = Math.max(max, head.value);

  function siftDown(i: number) {
    const head = heap[i];
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1;
      if (child + 1 < heap.length && heap[child + 1].value < heap[child].value) {
        child++;
      }
      if (head.value <= heap[child].value) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = head;
  }

  for (let i = Math.floor(heap.length / 2) - 1; i >= 0; i--) siftDown(i);
  while (true) {
    const head = heap[0];
    const span = max - head.value;
    if (Number.isFinite(span) && (best === null || span < best)) best = span;
    const next = head.positions[++head.index];
    if (next === undefined) return best;
    head.value = next;
    max = Math.max(max, next);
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
