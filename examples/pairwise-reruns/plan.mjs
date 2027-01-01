import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function check(ok, reason) {
  if (!ok) throw new TypeError(reason);
}

const label = (v) => typeof v === 'string' && /^[A-Za-z0-9._-]{1,48}$/.test(v);
const unique = (values) => values.length === new Set(values).size;
const minutes = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000;

function project({ axes, rows, passed, minutes: budget }) {
  check(
    Array.isArray(axes) &&
      axes.length >= 2 &&
      axes.length <= 6 &&
      axes.every(label) &&
      unique(axes),
    'Expected 2 to 6 distinct axes'
  );
  check(
    Array.isArray(rows) && rows.length > 0 && rows.length <= 16,
    'Expected 1 to 16 rows'
  );
  check(minutes(budget), 'Invalid minute allowance');
  const ids = new Set();
  const cells = new Set();
  const jobs = rows.map((row) => {
    check(
      Array.isArray(row) && row.length === axes.length + 2,
      'Wrong row width'
    );
    const id = row[0],
      cost = row.at(-1),
      values = row.slice(1, -1);
    check(label(id) && !ids.has(id), 'Invalid or duplicate ID');
    ids.add(id);
    check(
      values.every(label) && !cells.has(values.join('/')),
      'Invalid or duplicate cell'
    );
    cells.add(values.join('/'));
    check(cost === null || (minutes(cost) && cost > 0), 'Invalid job cost');
    const parts = axes.map((axis, i) => axis + '=' + values[i]);
    const pairs = parts.flatMap((a, i) =>
      parts.slice(i + 1).map((b) => a + ' & ' + b)
    );
    return { id, cost, pairs };
  });
  check(
    Array.isArray(passed) &&
      unique(passed) &&
      passed.every((id) => ids.has(id)),
    'Invalid passed IDs'
  );
  return jobs.sort((a, b) => compare(a.id, b.id));
}

function compare(a, b) {
  return a === b ? 0 : a < b ? -1 : 1;
}
const tie = (a, b) => compare(a.ids.join(','), b.ids.join(','));
const byCost = (a, b) =>
  a.minutes - b.minutes || a.ids.length - b.ids.length || tie(a, b);
const bySize = (a, b) =>
  a.ids.length - b.ids.length || a.minutes - b.minutes || tie(a, b);

export function plan(input) {
  check(
    input &&
      Object.keys(input).length === 4 &&
      ['axes', 'minutes', 'passed', 'rows'].every((k) =>
        Object.hasOwn(input, k)
      ),
    'Expected axes, minutes, passed, rows'
  );
  const jobs = project(input);
  const target = new Set(jobs.flatMap((j) => j.pairs));
  const passed = new Set(input.passed);
  const seen = new Set(
    jobs.filter((j) => passed.has(j.id)).flatMap((j) => j.pairs)
  );
  const missing = [...target].filter((p) => !seen.has(p)).sort();
  const available = jobs.filter((j) => !passed.has(j.id) && j.cost !== null);
  const blocked = missing.filter(
    (p) => !available.some((j) => j.pairs.includes(p))
  );
  let cheapest = null,
    fewest = null;

  // Positive costs let us stop as soon as the last missing pair is covered.
  function visit(start, left, ids, cost) {
    if (!left.length) {
      const candidate = { ids, minutes: cost };
      if (!cheapest || byCost(candidate, cheapest) < 0) cheapest = candidate;
      if (!fewest || bySize(candidate, fewest) < 0) fewest = candidate;
      return;
    }
    for (let i = start; i < available.length; i++) {
      const job = available[i];
      const next = left.filter((p) => !job.pairs.includes(p));
      if (next.length < left.length)
        visit(i + 1, next, [...ids, job.id], cost + job.cost);
    }
  }

  if (!blocked.length) visit(0, missing, [], 0);
  const shortfall = cheapest
    ? Math.max(0, cheapest.minutes - input.minutes)
    : null;
  const status = blocked.length
    ? 'blocked'
    : !missing.length
      ? 'covered'
      : shortfall
        ? 'over budget'
        : 'plan';
  return {
    status,
    covered: seen.size,
    required: target.size,
    missing,
    blocked,
    cheapest,
    fewest,
    shortfall,
  };
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const path = process.argv[2] || new URL('./matrix.json', import.meta.url);
  const report = plan(JSON.parse(readFileSync(path, 'utf8')));
  console.log(JSON.stringify(report, null, 2));
}
