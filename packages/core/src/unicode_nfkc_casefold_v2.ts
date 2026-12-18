import {
  UNICODE17_CCC,
  UNICODE17_COMPOSITION,
  UNICODE17_DECOMPOSITION,
  UNICODE17_NFKC_CASEFOLD,
  UNICODE17_STREAM_SAFE,
  UNICODE17_WHITE_SPACE,
  UNICODE17_WORD,
} from './unicode17_tables.js';

// The unicode-nfkc-v2 textQuery matcher folds text with frozen Unicode 17.0
// tables (see scripts/generate-unicode17-tables.mjs). It never calls
// String.prototype.normalize, toLowerCase or a Unicode property regular
// expression, so its output does not depend on the Unicode version of the
// JavaScript engine that runs it.

type Tables = {
  word: Int32Array;
  whiteSpace: Int32Array;
  ccc: Int32Array;
  decomposition: Map<number, number[]>;
  composition: Map<number, number>;
  supplementaryComposesSecond: Set<number>;
  casefoldSingle: Map<number, number[]>;
  casefoldRanges: Int32Array;
  casefoldRangeValues: number[][];
  streamSafe: Map<number, number>;
  // Per-BMP-code-point flags, so most code points skip every lookup.
  bmp: Uint8Array;
};

const HAS_CCC = 1;
const HAS_DECOMPOSITION = 2;
const HAS_CASEFOLD = 4;
const HAS_STREAM_SAFE = 8;
const COMPOSES_SECOND = 16;
const UNSTABLE = HAS_CCC | HAS_CASEFOLD | HAS_STREAM_SAFE | COMPOSES_SECOND;

let tables: Tables | undefined;

const MAX_NON_STARTERS = 30;
// Marks a UAX #15 Combining Grapheme Joiner inserted by the Stream-Safe step.
// It acts as a starter (blocks reordering and composition) and is removed at
// the end, as NFKC_Casefold removes U+034F. Fits in Uint32Array outside Unicode.
const STREAM_SAFE_BREAK = 0xffffffff;

const HANGUL_S = 0xac00;
const HANGUL_L = 0x1100;
const HANGUL_V = 0x1161;
const HANGUL_T = 0x11a7;
const HANGUL_L_COUNT = 19;
const HANGUL_V_COUNT = 21;
const HANGUL_T_COUNT = 28;
const HANGUL_N_COUNT = HANGUL_V_COUNT * HANGUL_T_COUNT;
const HANGUL_S_COUNT = HANGUL_L_COUNT * HANGUL_N_COUNT;

class Uint32Buffer {
  data: Uint32Array;
  length = 0;

  constructor(initialCapacity = 2048) {
    this.data = new Uint32Array(initialCapacity);
  }

  push(value: number): void {
    if (this.length === this.data.length) {
      const next = new Uint32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = value;
  }

  clear(): void {
    this.length = 0;
  }
}

function cps(value: string): number[] {
  return value.length === 0 ? [] : value.split(' ').map((s) => parseInt(s, 16));
}

function rangeList(value: string): Int32Array {
  const parts = value.split(',');
  const out = new Int32Array(parts.length * 2);
  parts.forEach((part, i) => {
    const [a, b] = part.split('.');
    out[i * 2] = parseInt(a, 16);
    out[i * 2 + 1] = parseInt(b ?? a, 16);
  });
  return out;
}

function load(): Tables {
  if (tables) return tables;
  const cccParts = UNICODE17_CCC.split(',');
  const ccc = new Int32Array(cccParts.length * 3);
  cccParts.forEach((part, i) => {
    const [range, value] = part.split(':');
    const [a, b] = range.split('.');
    ccc[i * 3] = parseInt(a, 16);
    ccc[i * 3 + 1] = parseInt(b ?? a, 16);
    ccc[i * 3 + 2] = parseInt(value, 16);
  });
  const decomposition = new Map<number, number[]>();
  for (const part of UNICODE17_DECOMPOSITION.split(',')) {
    const [cp, value] = part.split(':');
    decomposition.set(parseInt(cp, 16), cps(value));
  }
  const composition = new Map<number, number>();
  for (const part of UNICODE17_COMPOSITION.split(',')) {
    const [pair, value] = part.split(':');
    const [first, second] = cps(pair);
    composition.set(first * 0x110000 + second, parseInt(value, 16));
  }
  const casefoldSingle = new Map<number, number[]>();
  const ranges: number[] = [];
  const casefoldRangeValues: number[][] = [];
  for (const part of UNICODE17_NFKC_CASEFOLD.split(',')) {
    const [range, value] = part.split(':');
    const [a, b] = range.split('.');
    if (b === undefined) casefoldSingle.set(parseInt(a, 16), cps(value));
    else {
      ranges.push(parseInt(a, 16), parseInt(b, 16));
      casefoldRangeValues.push(cps(value));
    }
  }
  const streamSafe = new Map<number, number>();
  for (const part of UNICODE17_STREAM_SAFE.split(',')) {
    const [cp, value] = part.split(':');
    const [lead, trail, all] = value.split('.').map((s) => parseInt(s, 16));
    streamSafe.set(parseInt(cp, 16), (lead << 16) | (trail << 8) | all);
  }
  const bmp = new Uint8Array(0x10000);
  const flagRange = (a: number, b: number, flag: number) => {
    for (let cp = a; cp <= Math.min(b, 0xffff); cp++) bmp[cp] |= flag;
  };
  for (let i = 0; i < ccc.length; i += 3)
    flagRange(ccc[i], ccc[i + 1], HAS_CCC);
  for (const cp of decomposition.keys()) flagRange(cp, cp, HAS_DECOMPOSITION);
  for (const cp of casefoldSingle.keys()) flagRange(cp, cp, HAS_CASEFOLD);
  for (let i = 0; i < ranges.length; i += 2)
    flagRange(ranges[i], ranges[i + 1], HAS_CASEFOLD);
  for (const cp of streamSafe.keys()) flagRange(cp, cp, HAS_STREAM_SAFE);
  const supplementaryComposesSecond = new Set<number>();
  for (const key of composition.keys()) {
    const second = key % 0x110000;
    if (second <= 0xffff) flagRange(second, second, COMPOSES_SECOND);
    else supplementaryComposesSecond.add(second);
  }
  flagRange(HANGUL_V, HANGUL_V + HANGUL_V_COUNT - 1, COMPOSES_SECOND);
  flagRange(HANGUL_T + 1, HANGUL_T + HANGUL_T_COUNT - 1, COMPOSES_SECOND);
  const whiteSpace = rangeList(UNICODE17_WHITE_SPACE);
  tables = {
    bmp,
    word: rangeList(UNICODE17_WORD),
    whiteSpace,
    ccc,
    decomposition,
    composition,
    supplementaryComposesSecond,
    casefoldSingle,
    casefoldRanges: Int32Array.from(ranges),
    casefoldRangeValues,
    streamSafe,
  };
  return tables;
}

// Index of the [start, end] pair (stride entries per row) holding cp, or -1.
function findRange(list: Int32Array, stride: number, cp: number): number {
  let low = 0;
  let high = list.length / stride - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cp < list[mid * stride]) high = mid - 1;
    else if (cp > list[mid * stride + 1]) low = mid + 1;
    else return mid;
  }
  return -1;
}

function combiningClass(t: Tables, cp: number): number {
  if (
    cp < 0x300 ||
    cp === STREAM_SAFE_BREAK ||
    (cp <= 0xffff && (t.bmp[cp] & HAS_CCC) === 0)
  )
    return 0;
  const row = findRange(t.ccc, 3, cp);
  return row < 0 ? 0 : t.ccc[row * 3 + 2];
}

// NaN or a fraction would fall through both comparisons of findRange.
function isCodePoint(cp: number): boolean {
  return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff;
}

/** True when cp is a letter or a mark (General_Category L* or M*) in Unicode 17.0. */
export function isUnicode17WordCodePoint(cp: number): boolean {
  if (!isCodePoint(cp)) return false;
  if (cp < 0x80)
    return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
  return findRange(load().word, 2, cp) >= 0;
}

/** True when cp has the White_Space property in Unicode 17.0. */
export function isUnicode17WhiteSpace(cp: number): boolean {
  if (!isCodePoint(cp)) return false;
  if (cp < 0x80) return cp === 0x20 || (cp >= 0x09 && cp <= 0x0d);
  return findRange(load().whiteSpace, 2, cp) >= 0;
}

function pushCanonicalDecomposition(
  t: Tables,
  cp: number,
  out: Uint32Buffer
): void {
  if (cp < 0xc0) {
    out.push(cp);
    return;
  }
  const s = cp - HANGUL_S;
  if (s >= 0 && s < HANGUL_S_COUNT) {
    out.push(HANGUL_L + Math.floor(s / HANGUL_N_COUNT));
    out.push(HANGUL_V + Math.floor((s % HANGUL_N_COUNT) / HANGUL_T_COUNT));
    const tIndex = s % HANGUL_T_COUNT;
    if (tIndex !== 0) out.push(HANGUL_T + tIndex);
    return;
  }
  if (cp <= 0xffff && (t.bmp[cp] & HAS_DECOMPOSITION) === 0) {
    out.push(cp);
    return;
  }
  const mapped = t.decomposition.get(cp);
  if (mapped === undefined) out.push(cp);
  else for (const value of mapped) out.push(value);
}

// Stable sort of each run of non-starters by combining class. Long runs use
// Array.prototype.sort (stable, O(n log n)), so the cost stays bounded even
// when removed default-ignorables join runs the Stream-Safe step split.
function canonicalOrder(t: Tables, values: Uint32Buffer): void {
  const data = values.data;
  const len = values.length;
  let start = 0;
  while (start < len) {
    if (data[start] < 0x300 || combiningClass(t, data[start]) === 0) {
      start++;
      continue;
    }
    let end = start;
    while (
      end < len &&
      data[end] >= 0x300 &&
      combiningClass(t, data[end]) !== 0
    )
      end++;
    if (end - start > 1) {
      const run: Array<{ cp: number; index: number; ccc: number }> = new Array(
        end - start
      );
      for (let i = start; i < end; i++) {
        const cp = data[i];
        run[i - start] = { cp, index: i - start, ccc: combiningClass(t, cp) };
      }
      run.sort((a, b) => a.ccc - b.ccc || a.index - b.index);
      for (let i = 0; i < run.length; i++) data[start + i] = run[i].cp;
    }
    start = end;
  }
}

function caseFold(t: Tables, cp: number): number[] | undefined {
  if (cp <= 0xffff && (t.bmp[cp] & HAS_CASEFOLD) === 0) return undefined;
  const single = t.casefoldSingle.get(cp);
  if (single !== undefined) return single;
  const row = findRange(t.casefoldRanges, 2, cp);
  return row < 0 ? undefined : t.casefoldRangeValues[row];
}

function compose(t: Tables, first: number, second: number): number | undefined {
  const l = first - HANGUL_L;
  if (l >= 0 && l < HANGUL_L_COUNT) {
    const v = second - HANGUL_V;
    if (v >= 0 && v < HANGUL_V_COUNT)
      return HANGUL_S + (l * HANGUL_V_COUNT + v) * HANGUL_T_COUNT;
    return undefined;
  }
  const s = first - HANGUL_S;
  if (s >= 0 && s < HANGUL_S_COUNT && s % HANGUL_T_COUNT === 0) {
    const tIndex = second - HANGUL_T;
    if (tIndex > 0 && tIndex < HANGUL_T_COUNT) return first + tIndex;
    return undefined;
  }
  return t.composition.get(first * 0x110000 + second);
}

/**
 * toNFKC_Casefold (Unicode 17.0) of the UAX #15 Stream-Safe form of text:
 * 1. Stream-Safe: a CGJ is inserted before a code point when the run of
 *    non-starters (NFKD) would exceed 30;
 * 2. NFD, then each code point maps by NFKC_Casefold (case folding, NFKC and
 *    removal of default-ignorables such as U+00AD, U+034F, U+2060, U+FEFF);
 * 3. NFC. A CGJ inserted in step 1 blocks reordering and composition and is
 *    then removed.
 * For text whose non-starter runs stay within 30, the result is
 * toNFKC_Casefold except where canonical reordering moves a mark across
 * U+0345, because step 2 applies the mapping after NFD while Unicode's
 * toNFKC_Casefold (R5) has no NFD step. unicode-nfkc-v2 is this algorithm,
 * as specified in KIP-0007.
 */
export function foldUnicodeNfkcCasefoldV2(text: string): string {
  // ASCII-only text needs only A-Z to a-z.
  let ascii = true;
  for (let i = 0; i < text.length; i++)
    if (text.charCodeAt(i) >= 0x80) {
      ascii = false;
      break;
    }
  if (ascii)
    return text.replace(/[A-Z]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) + 0x20)
    );
  const t = load();
  // A stable code point is a starter that NFKC_Casefold leaves alone, that
  // never composes with what precedes it and that adds no non-starters. Runs
  // of them are copied as they are; every other run, together with the stable
  // starter just before it, goes through foldSegment. Each segment starts at
  // the start of the text or at a stable starter, so the result equals
  // foldSegment of the whole text.
  const parts: string[] = [];
  let copyFrom = 0;
  let i = 0;
  while (i < text.length) {
    const cp = text.codePointAt(i) as number;
    if (cp <= 0xffff && (t.bmp[cp] & UNSTABLE) === 0) {
      i += 1;
      continue;
    }
    const start =
      i > copyFrom && (t.bmp[text.charCodeAt(i - 1)] & UNSTABLE) === 0
        ? i - 1
        : i;
    let end = i + (cp > 0xffff ? 2 : 1);
    while (end < text.length) {
      const next = text.codePointAt(end) as number;
      if (next <= 0xffff && (t.bmp[next] & UNSTABLE) === 0) break;
      end += next > 0xffff ? 2 : 1;
    }
    if (start > copyFrom) parts.push(text.slice(copyFrom, start));
    parts.push(foldSegment(t, text, start, end));
    copyFrom = end;
    i = end;
  }
  if (copyFrom < text.length) parts.push(text.slice(copyFrom));
  return parts.length === 1 ? parts[0] : parts.join('');
}

const FOLD_CHUNK_THRESHOLD = 16_384;

function firstCanonicalCodePoint(t: Tables, cp: number): number {
  if (cp < 0xc0) return cp;
  const s = cp - HANGUL_S;
  if (s >= 0 && s < HANGUL_S_COUNT) {
    return HANGUL_L + Math.floor(s / HANGUL_N_COUNT);
  }
  if (cp <= 0xffff && (t.bmp[cp] & HAS_DECOMPOSITION) === 0) return cp;
  const mapped = t.decomposition.get(cp);
  return mapped === undefined || mapped.length === 0 ? cp : mapped[0];
}

function isHangulV(cp: number): boolean {
  return cp >= HANGUL_V && cp < HANGUL_V + HANGUL_V_COUNT;
}

function isHangulT(cp: number): boolean {
  return cp > HANGUL_T && cp < HANGUL_T + HANGUL_T_COUNT;
}

function isSelfEmptyFoldStarter(t: Tables, cp: number, info: number): boolean {
  if (info !== 0 || combiningClass(t, cp) !== 0) return false;
  if (cp <= 0xffff && (t.bmp[cp] & HAS_DECOMPOSITION) !== 0) return false;
  if (cp > 0xffff && t.decomposition.has(cp)) return false;
  const folded = caseFold(t, cp);
  return folded !== undefined && folded.length === 0;
}

// True when splitting right before `cp` is guaranteed to produce the exact
// same Stream-Safe + NFD + NFKC_Casefold + NFC output as folding the full run
// together: cp starts with a starter, never triggers a Stream-Safe break, resets
// the trailing non-starter count, does not fold away to empty, and its folded
// leading starter cannot compose with any preceding starter in `decomposed`.
function isSafeFoldChunkBoundary(
  t: Tables,
  cp: number,
  info: number,
  decomposed: Uint32Buffer
): boolean {
  if ((info & 0xff) !== 0 || (info >> 16) !== 0) return false;
  const s0 = firstCanonicalCodePoint(t, cp);
  if (combiningClass(t, s0) !== 0) return false;
  const folded = caseFold(t, s0);
  if (folded !== undefined && folded.length === 0) return false;
  const f0 = folded !== undefined ? folded[0] : s0;
  const d0 = firstCanonicalCodePoint(t, f0);
  if (combiningClass(t, d0) !== 0) return false;
  if (d0 <= 0xffff) {
    if (isHangulV(d0)) {
      if (decomposed.length === 0) return false;
      const last = decomposed.data[decomposed.length - 1];
      return isHangulV(last) || isHangulT(last);
    }
    if (isHangulT(d0)) {
      if (decomposed.length === 0) return false;
      const last = decomposed.data[decomposed.length - 1];
      return isHangulT(last);
    }
    if ((t.bmp[d0] & COMPOSES_SECOND) !== 0) return false;
  } else if (t.supplementaryComposesSecond.has(d0)) {
    return false;
  }
  return true;
}

function finishDecomposedChunk(
  t: Tables,
  decomposed: Uint32Buffer,
  mapped: Uint32Buffer,
  out: Uint32Buffer
): string {
  if (decomposed.length === 0) return '';
  canonicalOrder(t, decomposed);

  mapped.clear();
  const decData = decomposed.data;
  const decLen = decomposed.length;
  for (let i = 0; i < decLen; i++) {
    const cp = decData[i];
    if (cp === STREAM_SAFE_BREAK) {
      mapped.push(cp);
      continue;
    }
    if (cp < 0x80) {
      mapped.push(cp >= 0x41 && cp <= 0x5a ? cp + 0x20 : cp);
      continue;
    }
    const folded = caseFold(t, cp);
    if (folded === undefined) pushCanonicalDecomposition(t, cp, mapped);
    else {
      for (let j = 0; j < folded.length; j++) {
        pushCanonicalDecomposition(t, folded[j], mapped);
      }
    }
  }
  canonicalOrder(t, mapped);

  // Canonical composition (UAX #15, D117).
  out.clear();
  let starter = -1;
  let lastClass = 0;
  const mapData = mapped.data;
  const mapLen = mapped.length;
  for (let i = 0; i < mapLen; i++) {
    const cp = mapData[i];
    const cc =
      cp < 0x300 || cp === STREAM_SAFE_BREAK ? 0 : combiningClass(t, cp);
    if (
      starter >= 0 &&
      cp !== STREAM_SAFE_BREAK &&
      (cp <= 0xffff
        ? (t.bmp[cp] & COMPOSES_SECOND) !== 0
        : t.supplementaryComposesSecond.has(cp)) &&
      (out.length - 1 === starter || lastClass < cc)
    ) {
      const composite = compose(t, out.data[starter], cp);
      if (composite !== undefined) {
        out.data[starter] = composite;
        continue;
      }
    }
    if (cc === 0) {
      starter = cp === STREAM_SAFE_BREAK ? -1 : out.length;
      lastClass = 0;
    } else lastClass = cc;
    out.push(cp);
  }

  const outData = out.data;
  const outLen = out.length;
  const chunks: string[] = [];
  let chunk: number[] = [];
  for (let i = 0; i < outLen; i++) {
    const cp = outData[i];
    if (cp === STREAM_SAFE_BREAK) continue;
    chunk.push(cp);
    if (chunk.length === 4096) {
      chunks.push(String.fromCodePoint(...chunk));
      chunk = [];
    }
  }
  if (chunk.length > 0) chunks.push(String.fromCodePoint(...chunk));
  return chunks.length === 0
    ? ''
    : chunks.length === 1
      ? chunks[0]
      : chunks.join('');
}

function foldSegment(
  t: Tables,
  text: string,
  start: number,
  end: number
): string {
  const parts: string[] = [];
  const decomposed = new Uint32Buffer(2048);
  const mapped = new Uint32Buffer(2048);
  const out = new Uint32Buffer(2048);
  let nonStarters = 0;
  let lastWasEmptyFold = false;
  for (let i = start; i < end; ) {
    const cp = text.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;
    if (cp < 0xa0) {
      if (decomposed.length >= FOLD_CHUNK_THRESHOLD) {
        parts.push(finishDecomposedChunk(t, decomposed, mapped, out));
        decomposed.clear();
        lastWasEmptyFold = false;
      }
      nonStarters = 0;
      decomposed.push(cp);
      lastWasEmptyFold = false;
      continue;
    }
    // Non-starters of NFKD(cp): leading << 16 | trailing << 8 | all.
    const info =
      (cp > 0xffff || (t.bmp[cp] & HAS_STREAM_SAFE) !== 0
        ? t.streamSafe.get(cp)
        : undefined) ?? (combiningClass(t, cp) === 0 ? 0 : 0x010101);
    const lead = info >> 16;
    const all = info & 0xff;
    if (isSelfEmptyFoldStarter(t, cp, info)) {
      nonStarters = 0;
      if (!lastWasEmptyFold) {
        decomposed.push(cp);
        lastWasEmptyFold = true;
      }
      continue;
    }
    if (nonStarters + lead > MAX_NON_STARTERS) {
      if (decomposed.length >= FOLD_CHUNK_THRESHOLD) {
        parts.push(finishDecomposedChunk(t, decomposed, mapped, out));
        decomposed.clear();
      } else {
        decomposed.push(STREAM_SAFE_BREAK);
      }
      nonStarters = 0;
    } else if (
      decomposed.length >= FOLD_CHUNK_THRESHOLD &&
      isSafeFoldChunkBoundary(t, cp, info, decomposed)
    ) {
      parts.push(finishDecomposedChunk(t, decomposed, mapped, out));
      decomposed.clear();
    }
    nonStarters = all > 0 ? nonStarters + all : (info >> 8) & 0xff;
    pushCanonicalDecomposition(t, cp, decomposed);
    lastWasEmptyFold = false;
  }
  if (decomposed.length > 0) {
    parts.push(finishDecomposedChunk(t, decomposed, mapped, out));
  }
  return parts.length === 0
    ? ''
    : parts.length === 1
      ? parts[0]
      : parts.join('');
}

/**
 * Replaces each run of Unicode 17.0 White_Space with one U+0020 and trims the
 * ends. Used on folded text and folded terms before matching. Every
 * White_Space code point is in the BMP, checked against UNICODE17_WHITE_SPACE
 * (no host \s or \p{} dependency), and words are joined in 4096-word blocks so
 * large inputs do not build deep string ropes.
 */
export function collapseUnicode17WhiteSpace(text: string): string {
  const len = text.length;
  if (len === 0) return '';
  const blocks: string[] = [];
  let words: string[] = [];
  let start = -1;
  for (let i = 0; i <= len; i++) {
    const c = i < len ? text.charCodeAt(i) : 0x20;
    const space =
      c === 0x20 ||
      (c >= 0x09 && c <= 0x0d) ||
      (c >= 0x85 && isUnicode17WhiteSpace(c));
    if (!space) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      words.push(text.slice(start, i));
      if (words.length === 4096) {
        blocks.push(words.join(' '));
        words = [];
      }
      start = -1;
    }
  }
  if (words.length > 0) blocks.push(words.join(' '));
  return blocks.length === 0
    ? ''
    : blocks.length === 1
      ? blocks[0]
      : blocks.join(' ');
}
