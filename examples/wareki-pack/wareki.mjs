// Apache-2.0. Strict wareki <-> Gregorian conversion for Meiji 6 (1873) onward.
// The rules mirror the notes in skills/. No dependencies.

export const ERAS = [
  { name: 'Meiji', kanji: '明治', letter: 'M', start: '1868-10-23', end: '1912-07-29', offset: 1867 },
  { name: 'Taisho', kanji: '大正', letter: 'T', start: '1912-07-30', end: '1926-12-24', offset: 1911 },
  { name: 'Showa', kanji: '昭和', letter: 'S', start: '1926-12-25', end: '1989-01-07', offset: 1925 },
  { name: 'Heisei', kanji: '平成', letter: 'H', start: '1989-01-08', end: '2019-04-30', offset: 1988 },
  { name: 'Reiwa', kanji: '令和', letter: 'R', start: '2019-05-01', end: null, offset: 2018 },
];

export const GREGORIAN_ADOPTION = '1873-01-01';

const pad = (n, w = 2) => String(n).padStart(w, '0');

export function isoDate(y, m, d) {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

function realDate(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export class WarekiError extends Error {
  constructor(code, message, suggestion) {
    super(message);
    this.code = code;
    if (suggestion) this.suggestion = suggestion;
  }
}

/** Gregorian ISO date -> { era, year, label } */
export function fromGregorian(iso, { gannen = true } = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || !realDate(+m[1], +m[2], +m[3])) throw new WarekiError('BAD_DATE', `not a calendar date: ${iso}`);
  if (iso < GREGORIAN_ADOPTION) throw new WarekiError('PRE_GREGORIAN', `${iso} is before 1873-01-01; Japan used a lunisolar calendar then`);
  const era = ERAS.find((e) => iso >= e.start && (e.end === null || iso <= e.end));
  const year = +m[1] - era.offset;
  const yearText = year === 1 && gannen ? '元' : String(year);
  return { era: era.name, year, label: `${era.kanji}${yearText}年${+m[2]}月${+m[3]}日` };
}

/** Normalize full-width digits, square era signs and separators. */
export function normalize(text) {
  return String(text).normalize('NFKC').trim();
}

/** Parse a wareki string. Returns { era, year, month, day }. */
export function parseWareki(text) {
  const s = normalize(text);
  let m = /^(明治|大正|昭和|平成|令和)\s*(元|\d{1,4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?$/.exec(s);
  let era;
  if (m) era = ERAS.find((e) => e.kanji === m[1]);
  else {
    m = /^([MTSHRmtshr])\s*(元|\d{1,4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(s);
    if (m) era = ERAS.find((e) => e.letter === m[1].toUpperCase());
  }
  if (!m || !era) throw new WarekiError('BAD_FORMAT', `cannot parse wareki date: ${text}`);
  const year = m[2] === '元' ? 1 : +m[2];
  if (year < 1) throw new WarekiError('BAD_FORMAT', 'era year starts at 1');
  return { era: era.name, year, month: +m[3], day: +m[4] };
}

/** Wareki string -> Gregorian ISO date. Strict: the date must fall inside the era. */
export function toGregorian(text) {
  const p = parseWareki(text);
  const era = ERAS.find((e) => e.name === p.era);
  const y = era.offset + p.year;
  if (y > 9999 || !realDate(y, p.month, p.day)) throw new WarekiError('BAD_DATE', `not a calendar date: ${text}`);
  const iso = isoDate(y, p.month, p.day);
  if (iso < GREGORIAN_ADOPTION) throw new WarekiError('PRE_GREGORIAN', `${text} is before Meiji 6 (1873-01-01); a lunisolar table is needed`);
  if (iso < era.start || (era.end !== null && iso > era.end)) {
    const right = fromGregorian(iso);
    throw new WarekiError('OUTSIDE_ERA', `${text} is outside ${era.name} (${era.start}..${era.end ?? 'now'}); the date ${iso} is ${right.label}`, right.label);
  }
  return iso;
}
