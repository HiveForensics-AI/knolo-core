// SPDX-License-Identifier: Apache-2.0
// The fixture describes exported sample grids with the same time origin.
export function decide(row, reference) {
  if (
    !row.model ||
    !row.analysis ||
    !Number.isFinite(row.tempC) ||
    row.stepNs == null ||
    row.stopNs == null
  )
    return 'hold';
  if (
    row.model !== reference.model ||
    row.analysis !== 'TRAN' ||
    row.tempC !== reference.tempC
  )
    return 'reject';
  const { stepNs, stopNs } = row;
  if (
    !Number.isSafeInteger(stepNs) ||
    !Number.isSafeInteger(stopNs) ||
    stepNs <= 0 ||
    stopNs < reference.stopNs
  )
    return 'reject';
  return reference.stepNs % stepNs === 0 ? 'match' : 'reject';
}
