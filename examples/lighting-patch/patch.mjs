// A desk-sheet calculation only. No connection to a lighting controller.
export function repatch({ modes, fixtures, change }) {
  function check(ok, reason) {
    if (!ok) throw new Error(reason);
  }
  const label = (key) => typeof key === 'string' && key.trim().length > 0;
  const slot = (n) => Number.isInteger(n) && n >= 1 && n <= 512;
  check(
    modes && typeof modes === 'object' && !Array.isArray(modes),
    'Expected mode widths'
  );
  function width(mode) {
    check(
      label(mode) && Object.hasOwn(modes, mode) && slot(modes[mode]),
      'Unknown or invalid mode'
    );
    return modes[mode];
  }
  check(
    Array.isArray(change) && change.length === 2,
    'Expected [fixture, mode]'
  );
  const [target, mode] = change;
  const size = width(mode);
  check(Array.isArray(fixtures), 'Expected a fixture list');
  const labels = new Set();
  const sheets = new Map();
  let current;
  for (const row of fixtures) {
    check(
      Array.isArray(row) && row.length === 4,
      'Expected [fixture, universe, address, mode]'
    );
    const [id, universe, start, profile] = row;
    check(label(id) && !labels.has(id), 'Missing or repeated fixture name');
    labels.add(id);
    check(Number.isSafeInteger(universe) && universe >= 1, 'Invalid universe');
    const end = start + width(profile) - 1;
    check(slot(start) && slot(end), 'Invalid existing address range');
    if (!sheets.has(universe)) sheets.set(universe, new Array(513));
    const sheet = sheets.get(universe);
    for (let i = start; i <= end; i++) {
      check(!sheet[i], 'Existing patch already overlaps');
      sheet[i] = id;
    }
    if (id === target) current = { universe, start, end };
  }
  check(current, 'Unknown target fixture');
  const { universe, start, end } = current;
  const sheet = sheets.get(universe);
  sheet.fill(undefined, start, end + 1);
  const requestedEnd = start + size - 1;
  const conflicts = [];
  for (let i = start; i <= Math.min(512, requestedEnd); i++) {
    if (!sheet[i]) continue;
    const last = conflicts.at(-1);
    if (last?.fixture === sheet[i]) last.end = i;
    else conflicts.push({ fixture: sheet[i], start: i, end: i });
  }
  // Scan runs of free channels. Increasing address order resolves ties.
  let free = 0;
  let suggested = null;
  for (let i = 1; i <= 512; i++) {
    free = sheet[i] ? 0 : free + 1;
    if (free < size) continue;
    const candidate = i - size + 1;
    if (
      !suggested ||
      Math.abs(candidate - start) < Math.abs(suggested.start - start)
    ) {
      suggested = { start: candidate, end: i };
    }
  }
  return {
    universe,
    requested: { start, end: requestedEnd },
    overflow: Math.max(0, requestedEnd - 512),
    conflicts,
    suggested,
  };
}
