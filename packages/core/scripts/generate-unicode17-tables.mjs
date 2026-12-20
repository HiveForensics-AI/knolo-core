#!/usr/bin/env node
// Generates src/unicode17_tables.ts from the Unicode Character Database 17.0.0.
//
// Usage:
//   mkdir -p /tmp/ucd17 && cd /tmp/ucd17
//   for f in UnicodeData.txt DerivedNormalizationProps.txt PropList.txt; do
//     curl -sSO https://www.unicode.org/Public/17.0.0/ucd/$f
//   done
//   node packages/core/scripts/generate-unicode17-tables.mjs /tmp/ucd17
//
// The script refuses input files whose SHA-256 differs from the pinned values
// below, so the same inputs always produce the same output bytes. It uses only
// Node built-ins and never calls String.prototype.normalize, toLowerCase or a
// Unicode property regular expression: every value comes from the UCD files.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const UNICODE_VERSION = '17.0.0';
const SOURCES = {
  'UnicodeData.txt':
    '2e1efc1dcb59c575eedf5ccae60f95229f706ee6d031835247d843c11d96470c',
  'DerivedNormalizationProps.txt':
    '71fd6a206a2c0cdd41feb6b7f656aa31091db45e9cedc926985d718397f9e488',
  'PropList.txt':
    '130dcddcaadaf071008bdfce1e7743e04fdfbc910886f017d9f9ac931d8c64dd',
};

const ucdDir = process.argv[2];
if (!ucdDir) {
  console.error('usage: generate-unicode17-tables.mjs <ucd-17.0.0-dir> [out]');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const outPath =
  process.argv[3] ?? join(here, '..', 'src', 'unicode17_tables.ts');

const text = {};
for (const [name, sha] of Object.entries(SOURCES)) {
  const bytes = readFileSync(join(ucdDir, name));
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== sha)
    throw new Error(name + ': SHA-256 ' + actual + ' is not the pinned ' + sha);
  text[name] = bytes.toString('utf8');
}

const hex = (n) => n.toString(16);
const parseCp = (s) => parseInt(s, 16);
const dataLines = (src) =>
  src
    .split('\n')
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('@'));
const parseRange = (field) => {
  const [a, b] = field.trim().split('..');
  return [parseCp(a), parseCp(b ?? a)];
};

// UnicodeData.txt: general category, combining class, decomposition.
const gc = new Map();
const ccc = new Map();
const rawDecomp = new Map(); // cp -> { compat: boolean, cps: number[] }
{
  let pendingFirst = null;
  for (const line of text['UnicodeData.txt'].split('\n')) {
    if (!line) continue;
    const f = line.split(';');
    const cp = parseCp(f[0]);
    const name = f[1];
    const assign = (c) => {
      gc.set(c, f[2]);
      const cc = parseInt(f[3], 10);
      if (cc !== 0) ccc.set(c, cc);
    };
    if (name.endsWith(', First>')) {
      pendingFirst = cp;
      continue;
    }
    if (name.endsWith(', Last>')) {
      for (let c = pendingFirst; c <= cp; c++) assign(c);
      pendingFirst = null;
      continue;
    }
    assign(cp);
    if (f[5]) {
      const parts = f[5].split(' ');
      const compat = parts[0].startsWith('<');
      rawDecomp.set(cp, {
        compat,
        cps: (compat ? parts.slice(1) : parts).map(parseCp),
      });
    }
  }
}

// DerivedNormalizationProps.txt: Full_Composition_Exclusion and NFKC_CF.
const exclusions = new Set();
const nfkcCf = new Map(); // cp -> number[]
for (const line of dataLines(text['DerivedNormalizationProps.txt'])) {
  const f = line.split(';').map((s) => s.trim());
  if (f[1] === 'Full_Composition_Exclusion') {
    const [a, b] = parseRange(f[0]);
    for (let c = a; c <= b; c++) exclusions.add(c);
  } else if (f[1] === 'NFKC_CF') {
    const [a, b] = parseRange(f[0]);
    const mapped = f[2] ? f[2].split(' ').map(parseCp) : [];
    for (let c = a; c <= b; c++) nfkcCf.set(c, mapped);
  }
}

// PropList.txt: White_Space.
const whiteSpace = new Set();
for (const line of dataLines(text['PropList.txt'])) {
  const f = line.split(';').map((s) => s.trim());
  if (f[1] !== 'White_Space') continue;
  const [a, b] = parseRange(f[0]);
  for (let c = a; c <= b; c++) whiteSpace.add(c);
}

const HANGUL_S = 0xac00;
const HANGUL_COUNT = 11172;
const isHangul = (cp) => cp >= HANGUL_S && cp < HANGUL_S + HANGUL_COUNT;
const cccOf = (cp) => ccc.get(cp) ?? 0;

function fullDecomp(cp, compat) {
  const d = rawDecomp.get(cp);
  if (!d || (d.compat && !compat)) return [cp];
  return d.cps.flatMap((c) => fullDecomp(c, compat));
}
function reorder(cps) {
  const out = cps.slice();
  for (let i = 1; i < out.length; i++) {
    const c = cccOf(out[i]);
    if (c === 0) continue;
    let j = i;
    while (j > 0 && cccOf(out[j - 1]) > c) {
      [out[j - 1], out[j]] = [out[j], out[j - 1]];
      j--;
    }
  }
  return out;
}

function ranges(predicate) {
  const out = [];
  let start = -1;
  for (let cp = 0; cp <= 0x110000; cp++) {
    const on = cp <= 0x10ffff && predicate(cp);
    if (on && start < 0) start = cp;
    if (!on && start >= 0) {
      out.push(start === cp - 1 ? hex(start) : hex(start) + '.' + hex(cp - 1));
      start = -1;
    }
  }
  return out.join(',');
}

// [\p{L}\p{M}] for Unicode 17.0.
const WORD = ranges((cp) => {
  const g = gc.get(cp);
  return g !== undefined && (g[0] === 'L' || g[0] === 'M');
});
const WHITE_SPACE = ranges((cp) => whiteSpace.has(cp));

// Non-zero canonical combining classes as runs of equal values.
const cccRuns = [];
{
  let start = -1;
  let value = 0;
  for (let cp = 0; cp <= 0x110000; cp++) {
    const c = cp <= 0x10ffff ? cccOf(cp) : 0;
    if (c !== value) {
      if (value !== 0)
        cccRuns.push(
          (start === cp - 1 ? hex(start) : hex(start) + '.' + hex(cp - 1)) +
            ':' +
            hex(value)
        );
      start = cp;
      value = c;
    }
  }
}
const CCC = cccRuns.join(',');

// Full canonical decompositions (Hangul is algorithmic and not listed).
const decompEntries = [];
for (const cp of [...rawDecomp.keys()].sort((a, b) => a - b)) {
  if (rawDecomp.get(cp).compat) continue;
  decompEntries.push(
    hex(cp) + ':' + reorder(fullDecomp(cp, false)).map(hex).join(' ')
  );
}
const DECOMP = decompEntries.join(',');

// Primary composites: canonical pairs whose composite is not excluded.
const composeEntries = [];
for (const cp of [...rawDecomp.keys()].sort((a, b) => a - b)) {
  const d = rawDecomp.get(cp);
  if (d.compat || d.cps.length !== 2 || exclusions.has(cp)) continue;
  composeEntries.push(d.cps.map(hex).join(' ') + ':' + hex(cp));
}
const COMPOSE = composeEntries.join(',');

// NFKC_Casefold, with runs of equal mappings merged.
const cfEntries = [];
{
  const keys = [...nfkcCf.keys()].sort((a, b) => a - b);
  for (let i = 0; i < keys.length;) {
    const start = keys[i];
    const value = nfkcCf.get(start).map(hex).join(' ');
    let end = start;
    while (
      i + 1 < keys.length &&
      keys[i + 1] === end + 1 &&
      nfkcCf
        .get(keys[i + 1])
        .map(hex)
        .join(' ') === value
    ) {
      i++;
      end++;
    }
    i++;
    cfEntries.push(
      (start === end ? hex(start) : hex(start) + '.' + hex(end)) + ':' + value
    );
  }
}
const CASEFOLD = cfEntries.join(',');

// UAX #15 Stream-Safe Text Format needs, for each code point, the number of
// leading and trailing non-starters of its NFKD form, and whether that form
// is made only of non-starters. Only code points that differ from the default
// (a code point that does not decompose counts as itself) are listed.
const ssEntries = [];
for (let cp = 0; cp <= 0x10ffff; cp++) {
  if (isHangul(cp) || !rawDecomp.has(cp)) continue;
  const nfkd = reorder(fullDecomp(cp, true));
  let lead = 0;
  while (lead < nfkd.length && cccOf(nfkd[lead]) !== 0) lead++;
  let trail = 0;
  while (trail < nfkd.length && cccOf(nfkd[nfkd.length - 1 - trail]) !== 0)
    trail++;
  const all = lead === nfkd.length ? nfkd.length : 0;
  const self = cccOf(cp) !== 0;
  const dLead = self ? 1 : 0;
  const dAll = self ? 1 : 0;
  if (lead === dLead && trail === dLead && all === dAll) continue;
  ssEntries.push(hex(cp) + ':' + hex(lead) + '.' + hex(trail) + '.' + hex(all));
}
const STREAM_SAFE = ssEntries.join(',');

const body =
  '// Generated by packages/core/scripts/generate-unicode17-tables.mjs.\n' +
  '// Do not edit. Source: Unicode Character Database ' +
  UNICODE_VERSION +
  '.\n' +
  Object.entries(SOURCES)
    .map(([name, sha]) => '// ' + name + ' sha256 ' + sha + '\n')
    .join('') +
  '//\n' +
  '// Hex code points. "a.b" is an inclusive range. Lists are comma separated.\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_VERSION = ' +
  JSON.stringify(UNICODE_VERSION) +
  ';\n' +
  '/** General_Category L* or M*: start[.end] */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_WORD = ' +
  JSON.stringify(WORD) +
  ';\n' +
  '/** White_Space: start[.end] */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_WHITE_SPACE = ' +
  JSON.stringify(WHITE_SPACE) +
  ';\n' +
  '/** Canonical_Combining_Class != 0: start[.end]:ccc */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_CCC = ' +
  JSON.stringify(CCC) +
  ';\n' +
  '/** Full canonical decomposition, canonically ordered: cp:cp cp... */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_DECOMPOSITION = ' +
  JSON.stringify(DECOMP) +
  ';\n' +
  '/** Primary composites: first second:composite */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_COMPOSITION = ' +
  JSON.stringify(COMPOSE) +
  ';\n' +
  '/** NFKC_Casefold: start[.end]:mapping (empty mapping removes the code point) */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_NFKC_CASEFOLD = ' +
  JSON.stringify(CASEFOLD) +
  ';\n' +
  '/** UAX #15 Stream-Safe exceptions: cp:leading.trailing.allNonStarterLength */\n' +
  '/* prettier-ignore */\n' +
  'export const UNICODE17_STREAM_SAFE = ' +
  JSON.stringify(STREAM_SAFE) +
  ';\n';

writeFileSync(outPath, body);
const sha = createHash('sha256').update(body).digest('hex');
console.log(
  JSON.stringify({
    out: outPath,
    bytes: Buffer.byteLength(body),
    sha256: sha,
    word: WORD.split(',').length,
    whiteSpace: WHITE_SPACE.split(',').length,
    ccc: cccRuns.length,
    decomposition: decompEntries.length,
    composition: composeEntries.length,
    nfkcCasefold: cfEntries.length,
    streamSafe: ssEntries.length,
  })
);
