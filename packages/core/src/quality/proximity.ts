// src/quality/proximity.ts

// Posting lists normally arrive in token order. The span scan only reads
// them, so copy and sort only when a list needs repairing.
function orderedPositions(positions: number[]): readonly number[] {
  let previous = -Infinity;
  for (const position of positions) {
    if (!Number.isFinite(position) || position < previous) {
      return positions.filter(Number.isFinite).sort((a, b) => a - b);
    }
    previous = position;
  }
  return positions;
}

// Map<termId, positions[]>
export function minCoverSpan(posMap?: Map<number, number[]>): number | null {
  if (!posMap?.size) return null;
  const lists: (readonly number[])[] = [];
  for (const positions of posMap.values()) {
    if (posMap.size === 1) return positions.some(Number.isFinite) ? 0 : null;
    const list = orderedPositions(positions);
    if (list.length === 0) return null;
    lists.push(list);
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
    if (span === 0) return 0;
    if (best === null || span < best) best = span;

    // advance list with current min
    idx[minList]++;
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
