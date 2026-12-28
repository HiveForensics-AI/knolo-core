// SPDX-License-Identifier: Apache-2.0
export const stages = ['ingress', 'decode', 'present'];
const checkpoints = ['none', ...stages];
const uint32 = (x) => Number.isInteger(x) && x >= 0 && x < 2 ** 32;
const validRun = (x) => typeof x === 'string' && x.trim().length > 0;

function observed(row, { run, target }) {
  if (!Array.isArray(row) || row.length !== 3)
    throw new Error('Invalid window');
  const [epoch, lost, ids] = row;
  if (
    !validRun(epoch) ||
    !(lost === null || (Number.isSafeInteger(lost) && lost >= 0)) ||
    !Array.isArray(ids) ||
    ids.length > 3
  ) {
    throw new Error('Invalid observer record');
  }
  const bracket = [(target - 1) >>> 0, target, (target + 1) >>> 0];
  let previous = -1;
  for (const id of ids) {
    const index = bracket.indexOf(id);
    if (index <= previous) throw new Error('Expected an ordered ID window');
    previous = index;
  }
  if (epoch !== run) return '?';
  if (ids.includes(target)) return '+';
  return lost === 0 && ids.length === 2 ? '-' : '?';
}

// A valid path is a prefix of the pipeline. A positive raises the lower
// bound on its length, a certified absence lowers the upper bound.
export function triage(record) {
  if (!validRun(record?.run) || !uint32(record.target)) {
    throw new Error('Expected run and unsigned 32-bit target');
  }
  const signs = stages.map((stage) => observed(record[stage], record));
  let lo = 0;
  let hi = stages.length;
  for (const [i, sign] of signs.entries()) {
    if (sign === '+') lo = i + 1;
    if (sign === '-') hi = Math.min(hi, i);
  }
  return {
    signs: signs.join(''),
    possible: checkpoints.slice(lo, hi + 1),
    // With equal costs a complete observation here minimizes the larger
    // remaining branch. Prefer the earlier checkpoint when there is a tie.
    recheck: hi > lo ? stages[Math.floor((lo + hi - 1) / 2)] : null,
  };
}
