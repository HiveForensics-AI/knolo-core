// Input is a saved response from https://api.battle.training/api/open/ladder.
// Only the date and the numeric columns below can enter the knowledge image.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const fields = [
  'rank',
  'score',
  'rating',
  'rd',
  'sets',
  'wins',
  'losses',
  'draws',
];

export function readSnapshot(file) {
  const info = statSync(file);
  if (!info.isFile() || info.size > 4 * 1024 * 1024) {
    throw new Error('Expected a saved ladder JSON file of at most 4 MiB');
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function summarize({ dataset, license, updated_at: asOf, rows }) {
  if (dataset !== 'battle.training public ladder' || license !== 'CC-BY-4.0') {
    throw new Error('Expected the CC BY 4.0 public bot ladder');
  }
  if (
    typeof asOf !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(asOf) ||
    !Number.isFinite(Date.parse(asOf)) ||
    new Date(asOf).toISOString() !== asOf
  ) {
    throw new Error('Expected updated_at in UTC with millisecond precision');
  }
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 10000) {
    throw new Error('Expected between 2 and 10000 ranked rows');
  }

  // Project before hashing. No names, free text or external links are retained.
  const series = rows
    .map((row, i) => {
      const values = fields.map((key) => row?.[key]);
      if (
        !values.every((x) => Number.isSafeInteger(x) && Math.abs(x) <= 1e9) ||
        values.slice(3).some((x) => x < 0)
      ) {
        throw new Error(`Invalid number in row ${i + 1}`);
      }
      if (row.sets !== row.wins + row.losses + row.draws) {
        throw new Error(`Unbalanced set count in row ${i + 1}`);
      }
      return values;
    })
    .sort((a, b) => a[0] - b[0]);

  let reversals = 0;
  let first;
  for (const [i, [rank, score, rating]] of series.entries()) {
    if (rank !== i + 1 || (i > 0 && score > series[i - 1][1])) {
      throw new Error('Expected consecutive ranks in descending score order');
    }
    if (i && score < series[i - 1][1] && rating > series[i - 1][2]) {
      reversals++;
      first ??= rank;
    }
  }
  const digest = createHash('sha256')
    .update(JSON.stringify(series))
    .digest('hex');
  return { asOf, count: series.length, reversals, first, digest };
}

export function note({ asOf, count, reversals, first, digest }, synthetic) {
  const source = synthetic
    ? 'Synthetic teaching fixture. These rows do not describe real entrants.'
    : 'Derived from a user-supplied snapshot of battle.training open data, CC BY 4.0. Source https://battle.training/data. The calculation omits names and counts adjacent pairs.';
  return [
    '# Ladder snapshot',
    '',
    `As of ${asOf}, the snapshot contains ${count} ranked rows.`,
    `Adjacent score reversals: ${reversals} of ${count - 1} pairs.`,
    first
      ? `The first reversal is at ranks ${first - 1} and ${first}.`
      : 'No strict reversal was observed.',
    '',
    'A reversal means the lower-ranked bot has a higher rating but a strictly lower score. Tied scores do not count. Preserve the published ranks instead of sorting by rating.',
    '',
    source,
    `Numeric projection SHA-256: ${digest}`,
    '',
  ].join('\n');
}
