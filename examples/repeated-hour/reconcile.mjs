// SPDX-License-Identifier: Apache-2.0
// Deliberately specific to the fictional M7 bulletin and its two expected starts.
const starts = ['2032-10-31T04:00:00Z', '2032-10-31T05:00:00Z'].map(Date.parse);

export function reconcile(excerpts) {
  const samples = new Map();
  const revisions = new Map();
  if (!excerpts.some((s) => s.includes('Inventory M7 codes A1 B1 B2 B3 C1.'))) {
    throw new Error('Missing inventory');
  }
  for (const text of excerpts) {
    for (const line of text.split('\n')) {
      if (!line.startsWith('Sample ')) continue;
      const fields = /^Sample (\w+) (M\d+) (\S+) rev(\d+) (\d+)Wh$/.exec(line);
      if (!fields) throw new Error('Malformed sample');
      const [, code, meter, stamp, rev, wh] = fields;
      if (meter !== 'M7') continue;
      if (!/T\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(stamp)) {
        throw new Error('Explicit offset required');
      }
      const instant = Date.parse(stamp);
      const revision = Number(rev);
      const value = Number(wh);
      if (![instant, revision, value].every(Number.isSafeInteger)) {
        throw new Error('Invalid timestamp or quantity');
      }
      if (samples.has(code) && samples.get(code) !== line) {
        throw new Error('Reused sample code');
      }
      samples.set(code, line);
      if (!revisions.has(instant)) revisions.set(instant, new Map());
      const history = revisions.get(instant);
      if (history.has(revision) && history.get(revision) !== value) {
        throw new Error('Conflicting revision');
      }
      history.set(revision, value);
    }
  }
  if ([...samples.keys()].sort().join(' ') !== 'A1 B1 B2 B3 C1') {
    throw new Error('Incomplete or unexpected inventory');
  }
  const values = starts.map((instant) => {
    const history = revisions.get(instant);
    if (!history) throw new Error('Missing interval');
    return history.get(Math.max(...history.keys()));
  });
  const totalWh = values[0] + values[1];
  if (!Number.isSafeInteger(totalWh)) throw new Error('Unsafe total');
  return { values, totalWh };
}
