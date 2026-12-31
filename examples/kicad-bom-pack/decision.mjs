// SPDX-License-Identifier: Apache-2.0
export function decide(row, reference) {
  const pads = ['pad1', 'pad2', 'pad3'];
  if (
    !row.footprint ||
    pads.some((p) => !row[p]) ||
    !Number.isFinite(row.ratingV)
  )
    return 'hold';
  if (
    row.footprint !== reference.footprint ||
    pads.some((p) => row[p] !== reference[p])
  )
    return 'reject';
  return row.ratingV >= reference.ratingV ? 'match' : 'reject';
}
