#!/usr/bin/env node
// Regenerates test/fixtures/unicode17-fold-host-deviations.json from the
// Unicode Character Database 17.0.0, independently of src/ and dist/.
//
// Usage, from the repository root (the last argument may be --check, which
// compares the committed fixture with the recomputed one without writing it):
//   mkdir -p /tmp/ucd17
//   for f in UnicodeData.txt DerivedNormalizationProps.txt; do
//     curl -sSo /tmp/ucd17/$f https://www.unicode.org/Public/17.0.0/ucd/$f
//   done
//   node packages/core/scripts/generate-unicode17-fold-deviations-fixture.mjs /tmp/ucd17
//   node packages/core/scripts/generate-unicode17-fold-deviations-fixture.mjs /tmp/ucd17 --check
//
// Before it computes the fixture, the script checks its own canonical
// ordering, NFD and NFC against fixed cases and against the host's
// normalization of every code point, and exits 1 if one differs.
//
// The expected fold of each code point is computed here from the UCD files
// with this script's own parser and algorithms: canonical decomposition (NFD),
// the NFKC_CF mapping of each code point, then canonical composition (NFC),
// which is the unicode-nfkc-v2 fold for a single code point. The script never
// imports the implementation and never calls String.prototype.normalize on the
// folded side. It lists the code points whose fold differs from the host's
// NFKC + toLowerCase (with default-ignorables removed), so it needs a host
// whose ICU implements Unicode 17.0, and it refuses input files whose SHA-256
// differs from the pinned values.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PINNED = {
  'UnicodeData.txt':
    '2e1efc1dcb59c575eedf5ccae60f95229f706ee6d031835247d843c11d96470c',
  'DerivedNormalizationProps.txt':
    '71fd6a206a2c0cdd41feb6b7f656aa31091db45e9cedc926985d718397f9e488',
};

const args = process.argv.slice(2);
const check = args.includes('--check');
const positional = args.filter((arg) => arg !== '--check');
// An unknown or extra argument is rejected, so a misspelled --check cannot
// rewrite the committed fixture.
if (
  positional.length !== 1 ||
  positional[0].startsWith('-') ||
  args.filter((arg) => arg === '--check').length > 1
) {
  console.error(
    'usage: generate-unicode17-fold-deviations-fixture.mjs <ucd-dir> [--check]'
  );
  process.exit(2);
}
const dir = positional[0];
if (process.versions.unicode !== '17.0') {
  console.error('host ICU implements Unicode ' + process.versions.unicode);
  process.exit(2);
}

function read(name) {
  const bytes = readFileSync(join(dir, name));
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== PINNED[name]) throw new Error(name + ': SHA-256 ' + hash);
  return bytes.toString('utf8').split('\n');
}

const ccc = new Map();
const decomposition = new Map();
const compatibility = new Set();
for (const line of read('UnicodeData.txt')) {
  if (!line || line.startsWith('#')) continue;
  const f = line.split(';');
  const cp = parseInt(f[0], 16);
  if (Number(f[3]) !== 0) ccc.set(cp, Number(f[3]));
  if (f[5]) {
    const parts = f[5].trim().split(/\s+/);
    if (parts[0].startsWith('<')) {
      compatibility.add(cp);
      parts.shift();
    }
    decomposition.set(
      cp,
      parts.map((x) => parseInt(x, 16))
    );
  }
}

const excluded = new Set();
const nfkcCasefold = new Map();
const range = (text) => {
  const [a, b] = text.split('..').map((x) => parseInt(x, 16));
  return [a, b ?? a];
};
for (const raw of read('DerivedNormalizationProps.txt')) {
  const line = raw.split('#')[0].trim();
  if (!line) continue;
  const f = line.split(';').map((x) => x.trim());
  if (f[1] === 'Full_Composition_Exclusion') {
    const [a, b] = range(f[0]);
    for (let c = a; c <= b; c++) excluded.add(c);
  } else if (f[1] === 'NFKC_CF') {
    const [a, b] = range(f[0]);
    const value = f[2] ? f[2].split(/\s+/).map((x) => parseInt(x, 16)) : [];
    for (let c = a; c <= b; c++) nfkcCasefold.set(c, value);
  }
}

const cccOf = (cp) => ccc.get(cp) ?? 0;

// Canonical ordering (UAX #15): a stable insertion sort by combining class.
// The code point is saved before the loop, which overwrites seq[i].
function reorder(seq) {
  for (let i = 1; i < seq.length; i++) {
    const cp = seq[i];
    const c = cccOf(cp);
    if (c === 0) continue;
    let j = i;
    while (j > 0 && cccOf(seq[j - 1]) > c) {
      seq[j] = seq[j - 1];
      j--;
    }
    seq[j] = cp;
  }
}

function nfd(seq) {
  const out = [];
  const expand = (cp) => {
    const d = decomposition.get(cp);
    if (cp >= 0xac00 && cp <= 0xd7a3) {
      // Hangul syllables decompose algorithmically (UAX #15).
      const index = cp - 0xac00;
      expand(0x1100 + Math.floor(index / 588));
      expand(0x1161 + Math.floor((index % 588) / 28));
      if (index % 28 !== 0) expand(0x11a7 + (index % 28));
    } else if (d && !compatibility.has(cp)) d.forEach(expand);
    else out.push(cp);
  };
  seq.forEach(expand);
  reorder(out);
  return out;
}

const composition = new Map();
for (const [cp, d] of decomposition) {
  if (
    !compatibility.has(cp) &&
    d.length === 2 &&
    !excluded.has(cp) &&
    cccOf(d[0]) === 0
  )
    composition.set(d[0] * 0x110000 + d[1], cp);
}

function hangulComposition(a, b) {
  if (a >= 0x1100 && a <= 0x1112 && b >= 0x1161 && b <= 0x1175)
    return 0xac00 + ((a - 0x1100) * 21 + (b - 0x1161)) * 28;
  if (
    a >= 0xac00 &&
    a <= 0xd7a3 &&
    (a - 0xac00) % 28 === 0 &&
    b >= 0x11a8 &&
    b <= 0x11c2
  )
    return a + (b - 0x11a7);
  return undefined;
}

// Canonical composition (UAX #15), on the NFD of the input.
function nfc(input) {
  const seq = nfd(input);
  if (seq.length === 0) return seq;
  const out = [seq[0]];
  let starterPos = cccOf(seq[0]) === 0 ? 0 : -1;
  let starter = seq[0];
  let lastCcc = cccOf(seq[0]);
  for (let i = 1; i < seq.length; i++) {
    const cp = seq[i];
    const c = cccOf(cp);
    const composite =
      starterPos >= 0 && (lastCcc < c || lastCcc === 0)
        ? (hangulComposition(starter, cp) ??
          composition.get(starter * 0x110000 + cp))
        : undefined;
    if (composite !== undefined) {
      out[starterPos] = composite;
      starter = composite;
      continue;
    }
    if (c === 0) {
      starterPos = out.length;
      starter = cp;
    }
    lastCcc = c;
    out.push(cp);
  }
  return out;
}

function fold(cp) {
  const mapped = [];
  for (const c of nfd([cp]))
    mapped.push(...(nfkcCasefold.has(c) ? nfkcCasefold.get(c) : [c]));
  return nfc(mapped);
}

const host = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '');
const hex = (seq) => seq.map((c) => c.toString(16).toUpperCase()).join(' ');

// Self-test of the algorithms above. The fixture holds one row per code
// point, and no single code point of Unicode 17.0 decomposes into marks in
// decreasing combining-class order, so comparing the fixture alone would not
// notice a broken canonical ordering.
function selfTest() {
  const failures = [];
  let failureCount = 0;
  // At most 20 messages are kept; failureCount counts them all.
  const expect = (label, actual, expected) => {
    if (hex(actual) !== hex(expected)) {
      failureCount += 1;
      if (failures.length < 20)
        failures.push(
          label + ': got ' + hex(actual) + ', expected ' + hex(expected)
        );
    }
  };
  const points = (text) => [...text].map((c) => c.codePointAt(0));
  const ordered = (seq) => {
    const copy = [...seq];
    reorder(copy);
    return copy;
  };
  // U+0301 has combining class 230, U+0323 and U+0316 have 220.
  expect(
    'reorder 61 301 323',
    ordered([0x61, 0x301, 0x323]),
    [0x61, 0x323, 0x301]
  );
  expect(
    'reorder 61 301 316',
    ordered([0x61, 0x301, 0x316]),
    [0x61, 0x316, 0x301]
  );
  // Stable: U+0300 and U+0301 both have combining class 230.
  expect(
    'stable 61 301 300',
    ordered([0x61, 0x301, 0x300]),
    [0x61, 0x301, 0x300]
  );
  expect(
    'stable 61 300 301',
    ordered([0x61, 0x300, 0x301]),
    [0x61, 0x300, 0x301]
  );
  // A starter (combining class 0) is never moved past.
  expect(
    'starter 301 61 323',
    ordered([0x301, 0x61, 0x323]),
    [0x301, 0x61, 0x323]
  );
  for (const text of [
    'a\u0301\u0323',
    'D\u0307\u0323',
    '\uAC01',
    '\uD7A3',
    '\u1100\u1161',
    // U+030B (ccc 230) blocks U+0301 (ccc 230) from composing with a.
    'a\u030B\u0301',
    // Hangul LV syllable followed by a trailing jamo T.
    '\uAC00\u11A8',
  ]) {
    const label = hex(points(text));
    expect('NFD ' + label, nfd(points(text)), points(text.normalize('NFD')));
    expect('NFC ' + label, nfc(points(text)), points(text.normalize('NFC')));
  }
  // The host implements Unicode 17.0 (checked above).
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const c = String.fromCodePoint(cp);
    expect('NFD U+' + cp.toString(16), nfd([cp]), points(c.normalize('NFD')));
    expect('NFC U+' + cp.toString(16), nfc([cp]), points(c.normalize('NFC')));
  }
  if (failureCount > 0) {
    console.error(
      'self-test failed (' + failureCount + '):\n' + failures.join('\n')
    );
    process.exit(1);
  }
}
selfTest();

const fixture = {
  unicode: '17.0',
  fullCaseFolding: [],
  uppercaseFolding: [],
  other: [],
};
for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const folded = String.fromCodePoint(...fold(cp));
  const c = String.fromCodePoint(cp);
  const expected = host(c);
  if (folded === expected) continue;
  const row = [cp.toString(16).toUpperCase(), hex(fold(cp))];
  if (folded === host(c.toUpperCase())) fixture.fullCaseFolding.push(row);
  else if (folded === expected.toUpperCase().normalize('NFKC'))
    fixture.uppercaseFolding.push(row);
  else fixture.other.push(row);
}

const here = dirname(fileURLToPath(import.meta.url));
const out = join(
  here,
  '..',
  'test',
  'fixtures',
  'unicode17-fold-host-deviations.json'
);
if (check) {
  // Compare the data, so the layout of the committed file does not matter.
  // No formatting is needed for that.
  const same =
    JSON.stringify(JSON.parse(readFileSync(out, 'utf8'))) ===
    JSON.stringify(fixture);
  console.log(same ? 'fixture matches' : 'fixture differs');
  process.exit(same ? 0 : 1);
}
// Prettier-formatted, so running the script again leaves git status clean.
const prettier = await import('prettier');
writeFileSync(
  out,
  await prettier.format(JSON.stringify(fixture), {
    ...((await prettier.resolveConfig(out)) ?? {}),
    filepath: out,
  })
);
console.log(
  fixture.fullCaseFolding.length,
  fixture.uppercaseFolding.length,
  fixture.other.length
);
