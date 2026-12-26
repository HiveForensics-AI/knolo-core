// SPDX-License-Identifier: Apache-2.0
// Pure local arithmetic. No clock, filesystem or model calls.
const ms = 1_000_000n;
const half = 1n << 63n;

function signed(value, field) {
  // Refuse already-rounded JSON numbers and unbounded integer strings.
  if (typeof value !== 'string' || !/^(0|-?[1-9]\d{0,18})$/.test(value)) {
    throw new TypeError(field + ' must be a signed 64-bit decimal string');
  }
  const n = BigInt(value);
  if (n < -half || n >= half) throw new RangeError(field + ' exceeds int64');
  return n;
}

function tick(sample) {
  if (sample.tickNs == null) return null;
  return signed(sample.tickNs, 'tickNs');
}

function floorMs(value) {
  return value / ms - (value % ms < 0n ? 1n : 0n);
}

function unknown(wallDeltaMs, reason) {
  return {
    wallDeltaMs,
    elapsedNs: null,
    slow: null,
    compatibleWallMs: null,
    rule: 'unpaired',
    reason,
  };
}

/**
 * Diagnose an already paired start/end event. A domain identifies a single
 * timer instance and lifetime. The caller supplies a credible upper bound
 * on the real elapsed interval, below half the signed counter's full cycle.
 * All input time fields are decimal strings to preserve the last nanosecond.
 */
export function assess({ start, end, budgetNs, maxSpanNs, slackNs = '0' }) {
  const budget = signed(budgetNs, 'budgetNs');
  const maximum = signed(maxSpanNs, 'maxSpanNs');
  const slack = signed(slackNs, 'slackNs');
  if (budget <= 0n || maximum <= 0n || slack < 0n) {
    throw new RangeError(
      'budget and maximum must be positive, slack nonnegative'
    );
  }
  const wall =
    signed(end.wallMs, 'end.wallMs') - signed(start.wallMs, 'start.wallMs');
  const delta = wall.toString();
  const a = tick(start);
  const b = tick(end);
  if (a == null || b == null) return unknown(delta, 'missing-tick');
  if (
    typeof start.domain !== 'string' ||
    !start.domain.trim() ||
    start.domain !== end.domain
  ) {
    return unknown(delta, 'unmatched-domain');
  }

  // A signed counter can cross its positive limit in the middle of a span.
  // Reject implausible deltas instead of relabeling reversed events as slow.
  const elapsed = BigInt.asUintN(64, b - a);
  if (elapsed > maximum) return unknown(delta, 'outside-bound');

  // With floored millisecond endpoints, an interval of 12.75 ms can be
  // recorded as 12 or 13 ms, depending on the start phase within its ms.
  const lo = floorMs(elapsed - slack);
  const hi = -floorMs(-elapsed - slack);
  const rule = wall < lo ? 'behind' : wall > hi ? 'ahead' : 'compatible';
  return {
    wallDeltaMs: delta,
    elapsedNs: elapsed.toString(),
    slow: elapsed >= budget,
    compatibleWallMs: [lo.toString(), hi.toString()],
    rule,
    reason: null,
  };
}

// Only these fixed questions go to MCP. The event and its identifiers do not.
export const questions = Object.freeze({
  ahead: 'Can a forward jump create a false latency alarm?',
  behind: 'How should we handle a negative log duration after a rollback?',
  compatible: 'Can endpoint rounding hide a threshold crossing?',
  unpaired: 'Can we compare ticks across a process restart?',
});

export const drills = [
  {
    label: 'jump',
    wall: '5012',
    ticks: '12750000',
    rule: 'ahead',
    slow: false,
  },
  {
    label: 'stall',
    wall: '5012',
    ticks: '5012000000',
    rule: 'compatible',
    slow: true,
  },
  {
    label: 'restart',
    wall: '5012',
    ticks: '5012000000',
    rule: 'unpaired',
    slow: null,
  },
  {
    label: 'rollback',
    wall: '-2988',
    ticks: '12750000',
    rule: 'behind',
    slow: false,
  },
  {
    label: 'edge',
    wall: '13',
    ticks: '12750000',
    rule: 'compatible',
    slow: false,
  },
];

export function sample({ label, wall, ticks }) {
  // Use a start tick above Number.MAX_SAFE_INTEGER on purpose.
  const stamp = 1_800_000_000_000n;
  const tick = 9_007_199_254_740_993n;
  return {
    start: { wallMs: String(stamp), domain: 'demo-a', tickNs: String(tick) },
    end: {
      wallMs: String(stamp + BigInt(wall)),
      domain: label === 'restart' ? 'demo-b' : 'demo-a',
      tickNs: String(tick + BigInt(ticks)),
    },
    budgetNs: '1000000000',
    maxSpanNs: '60000000000',
  };
}
