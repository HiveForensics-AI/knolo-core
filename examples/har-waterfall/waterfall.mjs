// Compare the same set of GETs on two pages. Keep request data out of the result.
import assert from 'node:assert/strict';

function clock(value) {
  assert(
    typeof value === 'string' &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(
        value
      ) &&
      Number.isFinite(Date.parse(value)) &&
      value.slice(11, 13) !== '24' &&
      new Date(value.slice(0, 10) + 'T00:00:00Z').toISOString().slice(0, 10) ===
        value.slice(0, 10),
    'Expected an ISO timestamp with a zone and at most millisecond precision'
  );
  return Date.parse(value);
}

function duration(ms) {
  assert(
    Number.isFinite(ms) && ms >= 0 && ms <= 86400000,
    'Invalid HAR duration'
  );
  return Math.round(ms * 1000);
}

function route(request) {
  let url;
  try {
    url = new URL(request?.url);
  } catch {
    throw new Error('Invalid request URL');
  }
  assert(
    request.method === 'GET' && ['http:', 'https:'].includes(url.protocol),
    'Only HTTP(S) GETs are comparable'
  );
  return url.origin + url.pathname;
}

function pageRows({ log }) {
  assert(
    log?.version === '1.2' &&
      Array.isArray(log.pages) &&
      log.pages.length === 1 &&
      Array.isArray(log.entries) &&
      log.entries.length <= 5000,
    'Expected one HAR 1.2 page with up to 5000 requests'
  );
  const {
    pages: [page],
    entries,
  } = log;
  assert(typeof page?.id === 'string' && page.id, 'Missing page ID');
  const base = clock(page.startedDateTime);
  const rows = new Map();
  for (const entry of entries) {
    assert(entry?.pageref === page.id, 'Unknown page reference');
    const key = route(entry.request);
    assert(
      !rows.has(key),
      'Ambiguous route after removing the query and fragment'
    );
    const start = duration(clock(entry.startedDateTime) - base);
    const total = duration(entry.time);
    const wait = duration(entry.timings?.wait);
    assert(wait <= total, 'Waiting time exceeds request time');
    // Use HAR time once. Reconstructing it can count TLS twice inside connect.
    rows.set(key, { start, total, wait, end: start + total });
  }
  return rows;
}

// Sweep half-open request intervals in integer microseconds. Adding durations
// double-counts parallel work. Gaps include time before the first request.
function intervalUnion(rows) {
  const ordered = [...rows].sort((a, b) => a.start - b.start);
  let end = 0,
    busy = 0,
    sum = 0;
  for (const row of ordered) {
    sum += row.total;
    busy += Math.max(0, row.end - Math.max(end, row.start));
    end = Math.max(end, row.end);
  }
  return { elapsed: end, busy, gaps: end - busy, sum, excess: sum - busy };
}

export function compareHar(baseline, candidate) {
  const before = pageRows(baseline);
  const after = pageRows(candidate);
  assert(
    before.size && before.size === after.size,
    'Request sets differ or are empty'
  );
  const pairs = Array.from(before, ([key, old], i) => {
    assert(after.has(key), 'Request sets differ');
    return { id: 'R' + (i + 1), before: old, after: after.get(key) };
  });
  return {
    pairs,
    before: intervalUnion(before.values()),
    after: intervalUnion(after.values()),
  };
}

const ms = (us) => `${us / 1000} ms`;
const delta = (a, b) => (b > a ? '+' : '') + ms(b - a);

export function notes({ before, after, pairs }, labels = []) {
  function change(key) {
    return `${ms(before[key])} to ${ms(after[key])} (${delta(before[key], after[key])})`;
  }
  const notes = {
    'elapsed-window': [
      'Measure the window from page start through the final response.',
      `Elapsed time moved from ${change('elapsed')}. The last finishers were ${last('before', before)} before and ${last('after', after)} after.`,
      `At least one request was active for ${ms(before.busy)} before and ${ms(after.busy)} after. Total idle time changed from ${change('gaps')}.`,
      'A gap can include unrecorded work. A network trace alone cannot identify the cause or measure painting.',
    ],
    'parallel-overlap': [
      'Avoid counting concurrent downloads twice.',
      `Summed request durations went from ${change('sum')}. Excess from overlap went from ${change('excess')}.`,
      'Sort requests by start. Count only the part of each interval beyond the previous furthest finish. Add gaps to that union to get elapsed time. A triple overlap contributes two extra copies to the sum.',
      'Use the total reported for a request. HAR 1.2 includes TLS negotiation inside connect.',
    ],
  };
  function last(side, totals) {
    return pairs
      .filter((p) => p[side].end === totals.elapsed)
      .map((p) => p.id)
      .join(', ');
  }
  for (const [i, { id, before: a, after: b }] of pairs.entries()) {
    const prefix = labels[i] ? `The ${labels[i]} request ` : '';
    notes[`timing-${id.toLowerCase()}`] = [
      `Decompose the finish shift for ${id}.`,
      `${prefix}${id} finished at ${ms(a.end)} before and ${ms(b.end)} after (${delta(a.end, b.end)}).`,
      `Start moved from ${ms(a.start)} to ${ms(b.start)} (${delta(a.start, b.start)}). Duration changed from ${ms(a.total)} to ${ms(b.total)} (${delta(a.total, b.total)}).`,
      `Waiting for the response changed from ${ms(a.wait)} to ${ms(b.wait)} (${delta(a.wait, b.wait)}). All remaining phases combined changed by ${delta(a.total - a.wait, b.total - b.wait)}. Waiting includes network time.`,
    ];
  }
  return notes;
}
