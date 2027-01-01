// Positive savings mean a smaller build. Never combine different imports.
import assert from 'node:assert/strict';

function savings(base, isolated, combined) {
  const alone = isolated.map((value) => base - value);
  const sum = alone.reduce((total, change) => {
    assert.ok(Number.isSafeInteger(total + change), 'byte total out of range');
    return total + change;
  }, 0);
  const measured = base - combined;
  assert.ok(Number.isSafeInteger(measured - sum), 'byte total out of range');
  return { alone, sum, measured, interaction: measured - sum };
}

export function compare({ entry, base, isolated, combined }) {
  assert.ok(
    Array.isArray(isolated) && isolated.length >= 2,
    'need two or more isolated builds'
  );
  const keys = Object.keys(base).sort();
  const names = keys.filter((key) => key !== '_metadata');
  if (keys.includes('_metadata')) {
    assert.ok(
      Array.isArray(base._metadata?.trackedBundles),
      'invalid snapshot metadata'
    );
  }
  assert.ok(names.includes(entry), 'missing root import');
  for (const build of [base, ...isolated, combined]) {
    assert.deepEqual(Object.keys(build).sort(), keys, 'different import sets');
    assert.deepEqual(
      build._metadata,
      base._metadata,
      'different snapshot metadata'
    );
    for (const name of names) {
      for (const field of ['parsed', 'gzip']) {
        const n = build[name]?.[field];
        assert.ok(
          Number.isSafeInteger(n) && n >= 0,
          name + ' needs integer ' + field + ' bytes'
        );
      }
    }
  }
  return names.map((name) => {
    const delta = (field) =>
      savings(
        base[name][field],
        isolated.map((b) => b[name][field]),
        combined[name][field]
      );
    return { name, parsed: delta('parsed'), gzip: delta('gzip') };
  });
}

export function reviewNotes(input) {
  const rows = compare(input);
  const { entry, base, combined } = input;
  const { gzip, parsed } = rows.find((row) => row.name === entry);
  const notes = {
    'compression-interaction': [
      'Combined gzip savings for ' +
        entry +
        ' total ' +
        gzip.measured +
        ' bytes.',
      'The isolated savings (' +
        gzip.alone.join(', ') +
        ') sum to ' +
        gzip.sum +
        ' bytes.',
      'Subtracting the isolated sum leaves an interaction of ' +
        gzip.interaction +
        ' bytes.',
      'Parsed savings total ' +
        parsed.measured +
        ' bytes with an interaction of ' +
        parsed.interaction +
        ' bytes.',
      'Use the measured combined output for a release budget. Compression depends on surrounding bytes.',
      'These observations alone cannot isolate a cause for the interaction.',
    ],
    'snapshot-comparability': [
      'The root import ' +
        entry +
        ' uses ' +
        base[entry].gzip +
        ' gzip bytes before and ' +
        combined[entry].gzip +
        ' after.',
      'Check that the source base, dependencies, build flags, minifier and compressor match.',
      'Repeat the baseline before interpreting a small difference. Missing entries are not zero-byte bundles.',
      'A verified receipt identifies the query evidence. Rebuild to test a claim about the software.',
    ],
    'subpath-regressions': [
      'Subpath impact by import. Positive numbers mean bytes saved. Negative numbers mean growth.',
      'Do not sum these with the root. Each import has its own dependency graph.',
      ...rows
        .filter((row) => row.name !== entry)
        .map(
          ({ name, parsed, gzip }) =>
            name +
            ' saves ' +
            parsed.measured +
            ' parsed bytes and ' +
            gzip.measured +
            ' gzip bytes.'
        ),
    ],
  };
  return Object.entries(notes).map(([name, lines]) => ({
    name,
    markdown: [
      '---',
      'name: ' + name,
      'description: ' + name.replaceAll('-', ' ') + ' in a bundle review.',
      '---',
      '',
      ...lines,
      '',
    ].join('\n'),
  }));
}
