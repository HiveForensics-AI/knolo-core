import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  openEvidenceCatalog,
  parseCegSource,
  runRuleProducer,
  validateModelProposals,
} from '../dist/experimental/kar/authoring/index.js';

const encoder = new TextEncoder();

const image = createKnowledgeImageV5({
  actor: 'ceg-source-calendar-years-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Enterprise customers may not cancel.'),
      meta: { source: 'contract.md', namespace: 'legal' },
    },
  ],
});

function parseWith(validity) {
  return parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { contract: { label: 'Enterprise contract' }, cancel: {} },
      relations: [{ from: 'contract', type: 'prohibits', to: 'cancel' }],
      evidence: { clause: { source: 'contract.md', namespace: 'legal' } },
      bindings: [
        {
          concept: 'cancel',
          evidence: 'clause',
          requirements: ['cancel-barred'],
          ...validity,
        },
      ],
      requirements: ['cancel-barred'],
    })
  );
}

function validityErrors(validity) {
  return parseWith(validity)
    .diagnostics.filter((item) => item.code === 'CEG_INVALID_VALIDITY')
    .map((item) => item.path);
}

// For a date that must be accepted: the source parses, and the binding keeps the date as written.
function assertAccepted(validity) {
  const parsed = parseWith(validity);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  assert.deepEqual(validityErrors(validity), []);
  for (const [field, value] of Object.entries(validity)) {
    assert.equal(parsed.source.bindings[0][field], value, field);
  }
}

test('real dates in years 1 to 99 are accepted and compile', () => {
  const parsed = parseWith({
    validFrom: '0050-06-15',
    validUntil: '0099-12-31',
  });
  assert.equal(parsed.ok, true, JSON.stringify(parsed.diagnostics));
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const binding = compiled.sidecar.graph.bindings[0];
  assert.equal(binding.validFrom, '0050-06-15');
  assert.equal(binding.validUntil, '0099-12-31');
  assertAccepted({ validFrom: '0001-01-01' });
  assertAccepted({ validUntil: '0096-02-29' });
});

test('leap days follow the proleptic Gregorian calendar in every year', () => {
  assertAccepted({ validFrom: '0096-02-29' });
  assertAccepted({ validFrom: '0400-02-29' });
  assertAccepted({ validFrom: '2024-02-29' });
  assert.equal(validityErrors({ validFrom: '0097-02-29' }).length, 1);
  assert.equal(validityErrors({ validFrom: '0100-02-29' }).length, 1);
  assert.equal(validityErrors({ validFrom: '2023-02-29' }).length, 1);
});

test('impossible and malformed dates are still rejected', () => {
  for (const value of [
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-02-30',
    '0000-01-01',
    '0050-02-30',
    '2026-1-1',
    '26-01-01',
    '2026-01-01T00:00:00Z',
    '',
  ]) {
    assert.equal(validityErrors({ validFrom: value }).length, 1, value);
  }
  assertAccepted({ validFrom: '2026-01-01' });
  assertAccepted({ validFrom: '1999-12-31' });
  assertAccepted({ validFrom: '0100-01-01' });
  assertAccepted({ validFrom: '9999-12-31' });
});

function datePack(dateField) {
  return {
    format: 'ceg-domain-1',
    id: 'dates',
    version: '1',
    conceptKinds: [{ id: 'agreement' }],
    concepts: [{ name: 'effective-date', kind: 'agreement' }],
    relations: [],
    rules: [
      {
        id: 'date.v1',
        autoAccept: false,
        policyClass: 'NEEDS_REVIEW',
        kind: 'date',
        pattern: 'effective',
        dateField,
        reason: 'EXPLICIT_DATE',
        binding: { concept: 'effective-date', requirements: ['explicit-date'] },
      },
    ],
    planTemplates: {},
  };
}

// What the rule producer does with "The agreement is effective <tail>.":
// the date it proposes (or null), the number of proposals, and whether it
// reported a date cue without an explicit date.
function ruleRun(tail, dateField = 'validFrom') {
  const doc = createKnowledgeImageV5({
    actor: 'ceg-rule-date-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The agreement is effective ' + tail + '.'),
        meta: { source: 'terms.md' },
      },
    ],
  });
  const ran = runRuleProducer({ pack: datePack(dateField), image: doc.bytes });
  assert.equal(ran.ok, true, JSON.stringify(ran.run.diagnostics));
  const bindings = ran.run.proposals.flatMap(
    (proposal) => proposal.fragment.bindings ?? []
  );
  return {
    date: bindings.length === 0 ? null : (bindings[0][dateField] ?? null),
    proposals: ran.run.proposals.length,
    incomplete: ran.run.diagnostics.some(
      (item) => item.code === 'CEG_PRODUCER_INCOMPLETE_REFERENCE'
    ),
  };
}

function assertRuleDate(tail, expected, dateField = 'validFrom') {
  const got = ruleRun(tail, dateField);
  assert.equal(got.date, expected, tail);
  assert.equal(got.proposals, 1, tail);
  assert.equal(got.incomplete, false, tail);
}

// A rejected date gives no proposal and the date-cue warning.
function assertRuleRejects(tail, dateField = 'validFrom') {
  const got = ruleRun(tail, dateField);
  assert.equal(got.date, null, tail);
  assert.equal(got.proposals, 0, tail);
  assert.equal(got.incomplete, true, tail);
}

test('the rule producer reads a date in the years 1 to 99, for validFrom and validUntil', () => {
  for (const field of ['validFrom', 'validUntil']) {
    assertRuleDate('0050-06-15', '0050-06-15', field);
    assertRuleDate('0001-01-01', '0001-01-01', field);
    assertRuleDate('2026-01-01', '2026-01-01', field);
  }
});

test('the rule producer does not read a date out of a longer number', () => {
  for (const field of ['validFrom', 'validUntil']) {
    for (const tail of [
      '10050-06-15',
      '0050-06-150',
      '12026-01-01',
      '2026-01-011',
      '10050-06-150',
    ]) {
      assertRuleRejects(tail, field);
    }
  }
  // Neighbours that are not digits are fine.
  for (const tail of [
    'v2026-01-01',
    '(2026-01-01)',
    '2026-01-01x',
    '- 2026-01-01',
  ]) {
    assertRuleDate(tail, '2026-01-01');
  }
});

test('any decimal digit next to a date makes it part of a longer number', () => {
  const digits = {
    'an Arabic-Indic digit': '\u0661',
    'a fullwidth digit': '\uff19',
    'a Devanagari digit': '\u0967',
    'a mathematical digit outside the basic plane': '\u{1d7ce}',
    'a Sunuwar digit (Unicode 16.0)': '\u{11bf0}',
    'a Nag Mundari digit (Unicode 15.0)': '\u{1e4f0}',
    'a Garay digit (Unicode 16.0)': '\u{10d40}',
    'a Tolong Siki digit (Unicode 17.0)': '\u{11de0}',
  };
  for (const digit of Object.values(digits)) {
    assertRuleRejects(digit + '2026-01-01');
    assertRuleRejects('2026-01-01' + digit);
    assertRuleRejects(digit + '2026-01-01', 'validUntil');
    // The same digit one space away is not part of the date.
    assertRuleDate(digit + ' 2026-01-01', '2026-01-01');
    assertRuleDate('2026-01-01 ' + digit, '2026-01-01');
  }
  // Circled one and one half are numbers, but not decimal digits (category No).
  assertRuleDate('\u24602026-01-01', '2026-01-01');
  assertRuleDate('\u00bd2026-01-01', '2026-01-01');
});

test('the date window of the rule producer is checked with the text around it', () => {
  const date = '2026-01-01';
  // The window is 2,000 characters after the cue.
  // ruleRun puts one space between the cue and its tail.
  const tailPad = ' '.repeat(2000 - date.length - 1);
  // A date that ends exactly at the end of the window is read.
  assertRuleDate(tailPad + date, date);
  // A digit just past the end of the window still belongs to the number.
  assertRuleRejects(tailPad + date + '9');
  // The same with an astral decimal digit, which is two UTF-16 units long.
  assertRuleRejects(tailPad + date + '\u{1d7ce}');
  assertRuleRejects(tailPad + date + '\u{11bf0}');
  // A date that starts inside the window and ends after it is not matched.
  assertRuleRejects(' '.repeat(2000 - 6) + date);
});

test('the rule producer takes the first date after the cue, even when it is rejected', () => {
  // The first date in the window decides, as before this change: a date that is
  // part of a longer number is rejected and the next one is not tried.
  assertRuleDate('0050-06-15 and 2026-01-01', '0050-06-15');
  assertRuleRejects('12026-01-01 and 2026-02-02');
  assertRuleRejects('2026-02-30 and 2026-02-02');
});

const proposalText =
  'The term starts on 10050-06-15 and ends on 0050-06-15. Renewal is 2026-01-01.';

// What the model producer does with one binding that quotes <quote>: the
// validFrom and validUntil it keeps, whether it still proposes the binding, and
// the paths of its "date not present" warnings. Pass catalog false to run
// without evidence text.
function modelRun(text, fields, { quote, span, catalog = true } = {}) {
  const doc = createKnowledgeImageV5({
    actor: 'ceg-model-date-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { source: 'terms.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(doc.bytes);
  assert.equal(opened.ok, true);
  const ran = validateModelProposals({
    output: {
      format: 'ceg-model-proposals-1',
      model: { id: 'mock', version: '0' },
      concepts: [],
      relations: [],
      bindings: [
        {
          concept: 'termination',
          evidenceId: opened.catalog.objects[0].id,
          requirements: ['termination-right'],
          ...(quote === undefined ? {} : { quote }),
          ...(span ? { span } : {}),
          ...fields,
          confidence: 0.4,
        },
      ],
      aliases: [],
    },
    ...(catalog ? { catalog: opened.catalog } : {}),
  });
  assert.equal(ran.ok, true, JSON.stringify(ran.run.diagnostics));
  const bindings = ran.run.proposals.flatMap(
    (proposal) => proposal.fragment.bindings ?? []
  );
  return {
    binding: bindings[0] ?? null,
    warnings: ran.run.diagnostics
      .filter((item) => item.code === 'CEG_PRODUCER_INCOMPLETE_REFERENCE')
      .map((item) => item.path),
  };
}

// The date is kept and nothing is reported.
function assertKept(text, fields, options) {
  const got = modelRun(text, fields, options);
  assert.ok(got.binding, JSON.stringify(options));
  for (const [field, value] of Object.entries(fields)) {
    assert.equal(got.binding[field], value, field);
  }
  assert.deepEqual(got.warnings, [], JSON.stringify(options));
}

// The binding is still proposed, without the date, and the date is reported as not present.
function assertDropped(text, fields, options) {
  const got = modelRun(text, fields, options);
  assert.ok(got.binding, JSON.stringify(options));
  for (const field of Object.keys(fields)) {
    assert.equal(got.binding[field], undefined, field);
  }
  assert.deepEqual(
    got.warnings,
    Object.keys(fields).map((field) => 'bindings[0].' + field),
    JSON.stringify(options)
  );
}

test('the model producer keeps a quoted date in the years 1 to 99', () => {
  assertKept(
    proposalText,
    { validFrom: '0050-06-15' },
    { quote: 'ends on 0050-06-15' }
  );
  assertKept(
    proposalText,
    { validUntil: '0050-06-15' },
    { quote: 'ends on 0050-06-15' }
  );
  assertKept(
    proposalText,
    { validFrom: '2026-01-01' },
    { quote: 'Renewal is 2026-01-01' }
  );
  assertKept(
    proposalText,
    { validFrom: '0050-06-15', validUntil: '2026-01-01' },
    { quote: 'ends on 0050-06-15. Renewal is 2026-01-01' }
  );
});

test('the model producer does not take a date out of a longer number', () => {
  for (const field of ['validFrom', 'validUntil']) {
    assertDropped(
      proposalText,
      { [field]: '0050-06-15' },
      { quote: 'starts on 10050-06-15' }
    );
    assertDropped(
      'Ends on 2026-01-011.',
      { [field]: '2026-01-01' },
      { quote: 'Ends on 2026-01-011' }
    );
  }
  // One date is dropped while the other is kept: validFrom is inside 10050-06-15,
  // validUntil is a date on its own, and only validFrom is reported.
  const mixedText = 'The term starts on 10050-06-15. Renewal is 2026-01-01.';
  const mixedQuote = 'starts on 10050-06-15. Renewal is 2026-01-01';
  const dropped = modelRun(
    mixedText,
    { validFrom: '0050-06-15', validUntil: '2026-01-01' },
    { quote: mixedQuote }
  );
  assert.ok(dropped.binding);
  assert.equal(dropped.binding.validFrom, undefined);
  assert.equal(dropped.binding.validUntil, '2026-01-01');
  assert.deepEqual(dropped.warnings, ['bindings[0].validFrom']);
  // The reverse: validFrom is the standalone date, validUntil is inside the longer number.
  const reverse = modelRun(
    mixedText,
    { validFrom: '2026-01-01', validUntil: '0050-06-15' },
    { quote: mixedQuote }
  );
  assert.ok(reverse.binding);
  assert.equal(reverse.binding.validFrom, '2026-01-01');
  assert.equal(reverse.binding.validUntil, undefined);
  assert.deepEqual(reverse.warnings, ['bindings[0].validUntil']);
  // The date is kept when the quote also holds it on its own.
  assertKept(
    proposalText,
    { validFrom: '0050-06-15' },
    { quote: 'starts on 10050-06-15 and ends on 0050-06-15' }
  );
});

test('the model producer does not take a quote that is a slice of a longer number', () => {
  const text = 'The term starts on 10050-06-15. Renewal is 2026-01-01.';
  const at = text.indexOf('0050-06-15');
  const span = { start: at, end: at + '0050-06-15'.length };
  // The quote is exactly the tail of 10050-06-15, by quote alone, by quote and span, and by span alone.
  assertDropped(text, { validFrom: '0050-06-15' }, { quote: '0050-06-15' });
  assertDropped(
    text,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15', span }
  );
  assertDropped(text, { validFrom: '0050-06-15' }, { span });
  assertDropped(text, { validUntil: '0050-06-15' }, { span });
  // A date that is cut off after its last digit, or before its first, is also part of a longer number.
  const long = 'Ends on 2026-01-019 today.';
  const from = long.indexOf('2026-01-01');
  assertDropped(
    long,
    { validFrom: '2026-01-01' },
    { span: { start: from, end: from + 10 } }
  );
  assertDropped(long, { validFrom: '2026-01-01' }, { quote: '2026-01-01' });
  // The same quote is kept when the evidence holds it as a date on its own.
  assertKept(
    'The term starts on 0050-06-15.',
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15' }
  );
  assertKept(
    'The term starts on 0050-06-15.',
    { validFrom: '0050-06-15' },
    { span: { start: 19, end: 29 } }
  );
  // A quote that occurs twice is placed by its span: the span picks the occurrence.
  const twice = 'Ends 10050-06-15. Also ends 0050-06-15.';
  const first = twice.indexOf('0050-06-15');
  const second = twice.lastIndexOf('0050-06-15');
  assertDropped(
    twice,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15', span: { start: first, end: first + 10 } }
  );
  assertKept(
    twice,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15', span: { start: second, end: second + 10 } }
  );
  // Without a span any occurrence that stands on its own is enough.
  assertKept(twice, { validFrom: '0050-06-15' }, { quote: '0050-06-15' });
  // A span that encloses the quote without being equal to it is rejected by grounded(),
  // so the date is never looked up in text outside the span.
  const enclosingDoc = createKnowledgeImageV5({
    actor: 'ceg-model-date-enclosing-span',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(twice),
        meta: { source: 'terms.md' },
      },
    ],
  });
  const enclosingCatalog = openEvidenceCatalog(enclosingDoc.bytes);
  assert.equal(enclosingCatalog.ok, true);
  const enclosing = validateModelProposals({
    output: {
      format: 'ceg-model-proposals-1',
      model: { id: 'mock', version: '0' },
      concepts: [],
      relations: [],
      bindings: [
        {
          concept: 'termination',
          evidenceId: enclosingCatalog.catalog.objects[0].id,
          requirements: ['termination-right'],
          quote: '0050-06-15',
          span: { start: 0, end: twice.length },
          validFrom: '0050-06-15',
          confidence: 0.4,
        },
      ],
      aliases: [],
    },
    catalog: enclosingCatalog.catalog,
  });
  const enclosingDiagnostics = enclosing.ok
    ? enclosing.run.diagnostics
    : enclosing.diagnostics;
  assert.equal(
    enclosingDiagnostics.some(
      (item) =>
        item.code === 'CEG_PRODUCER_OUTPUT_INVALID' &&
        item.path === 'bindings[0]'
    ),
    true
  );
  const enclosingBindings = enclosing.ok
    ? enclosing.run.proposals.flatMap(
        (proposal) => proposal.fragment.bindings ?? []
      )
    : [];
  assert.deepEqual(enclosingBindings, []);
});

test('the model producer treats any decimal digit next to the date as part of a longer number', () => {
  for (const digit of [
    '\u0661',
    '\uff19',
    '\u{1d7ce}',
    '\u{11bf0}',
    '\u{1e4f0}',
    '\u{11de0}',
  ]) {
    const before = 'Ends ' + digit + '2026-01-01.';
    assertDropped(
      before,
      { validFrom: '2026-01-01' },
      { quote: before.slice(0, -1) }
    );
    assertDropped(before, { validFrom: '2026-01-01' }, { quote: '2026-01-01' });
    const after = 'Ends 2026-01-01' + digit + '.';
    assertDropped(
      after,
      { validFrom: '2026-01-01' },
      { quote: after.slice(0, -1) }
    );
    // The digit is right after the quote, which ends at the last digit of the date.
    assertDropped(after, { validFrom: '2026-01-01' }, { quote: '2026-01-01' });
    assertDropped(after, { validUntil: '2026-01-01' }, { quote: '2026-01-01' });
    const apart = 'Ends ' + digit + ' 2026-01-01.';
    assertKept(
      apart,
      { validFrom: '2026-01-01' },
      { quote: 'Ends ' + digit + ' 2026-01-01' }
    );
  }
});

test('without evidence text the model producer can only check the quote', () => {
  // Documented limit: with no catalog there is no text around the quote.
  assertDropped(
    proposalText,
    { validFrom: '0050-06-15' },
    { quote: 'starts on 10050-06-15', catalog: false }
  );
  assertKept(
    proposalText,
    { validFrom: '0050-06-15' },
    { quote: 'ends on 0050-06-15', catalog: false }
  );
  assertKept(
    proposalText,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15', catalog: false }
  );
  // A date that is not in the quote at all is dropped, with or without a catalog.
  assertDropped(
    proposalText,
    { validFrom: '2026-01-01' },
    { quote: 'ends on 0050-06-15', catalog: false }
  );
  assertDropped(
    proposalText,
    { validFrom: '2026-01-01' },
    { quote: 'ends on 0050-06-15' }
  );
});

test('the model producer handles many repeated rejected occurrences of the quote', () => {
  // 5,000 quote occurrences, each holding the date inside 10050-06-15, then optionally
  // the date on its own, then 5,000 more rejected occurrences.
  const rejected = 'n 10050-06-15 '.repeat(5000);
  const allRejected = rejected + rejected;
  const withStandalone = rejected + 'ends on 0050-06-15 ' + rejected;
  const started = performance.now();
  assertDropped(
    allRejected,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15' }
  );
  assertDropped(
    allRejected,
    { validUntil: '0050-06-15' },
    { quote: 'n 10050-06-15' }
  );
  assertKept(
    withStandalone,
    { validFrom: '0050-06-15' },
    { quote: '0050-06-15' }
  );
  assertDropped(
    withStandalone,
    { validFrom: '0050-06-15' },
    { quote: 'n 10050-06-15' }
  );
  const elapsed = performance.now() - started;
  // Generous bound: the four runs take well under a second on Node 20 and 24.
  assert.ok(elapsed < 20000, 'took ' + elapsed + ' ms');
});
