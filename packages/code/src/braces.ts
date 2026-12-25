import type { CodeKind } from './scan.js';

export type Range = { start: number; end: number };

/** One declaration. Offsets are UTF-16 indexes into the file text. */
export type SourceItem = Range & {
  kind: CodeKind;
  name: string;
  signature: string;
};

/**
 * A file with every comment, string, and character literal blanked out, so a
 * brace or a keyword in `code` is a real one. Offsets are those of `text`.
 */
export type MaskedSource = { text: string; code: string; comments: Range[] };

/** The end of the literal or comment that starts at `index`, if one does. */
export type LiteralReader = (
  text: string,
  index: number
) => { end: number; comment: boolean } | undefined;

export function maskSource(text: string, read: LiteralReader): MaskedSource {
  const comments: Range[] = [];
  let code = '';
  let copied = 0;
  let index = 0;
  while (index < text.length) {
    const literal = read(text, index);
    if (!literal) {
      index += 1;
      continue;
    }
    const { end, comment } = literal;
    const blank = text
      .slice(index, end)
      .replace(/[^\n]/gu, (char) => ' '.repeat(char.length));
    code += text.slice(copied, index);
    // Quotes stay, so a literal still counts as a token.
    code += comment ? blank : `"${blank.slice(1, -1)}"`.slice(0, blank.length);
    if (comment) comments.push({ start: index, end });
    index = end;
    copied = end;
  }
  return { text, code: code + text.slice(copied), comments };
}

/**
 * The index after the escaped literal whose opening quote is at `start`. With
 * `oneLine`, a quote that is not closed ends at the line break.
 */
export function quotedEnd(
  text: string,
  start: number,
  oneLine = false
): number {
  const quote = text[start];
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === quote) return index + 1;
    else if (oneLine && text[index] === '\n') return index;
  }
  return text.length;
}

const CLOSERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** The index after the bracket that closes the one at `open`. */
export function closingEnd(code: string, open: number): number {
  const expected: string[] = [];
  for (let index = open; index < code.length; index += 1) {
    const char = code[index] as string;
    const closer = CLOSERS[char];
    if (closer) expected.push(closer);
    else if (char === expected[expected.length - 1]) {
      expected.pop();
      if (expected.length === 0) return index + 1;
    }
  }
  return code.length;
}

/** The index of the first of these characters that is outside of brackets. */
export function findOutside(code: string, from: number, stops: string): number {
  let index = from;
  while (index < code.length && !stops.includes(code[index] ?? '')) {
    index = '([{'.includes(code[index] ?? '')
      ? closingEnd(code, index)
      : index + 1;
  }
  return index;
}

/** The index after a match of the sticky `pattern` at `from`. */
export function matchEnd(
  pattern: RegExp,
  code: string,
  from: number
): number | undefined {
  pattern.lastIndex = from;
  return pattern.test(code) ? pattern.lastIndex : undefined;
}

/** The index of the next character that is not a space. */
export function skipSpace(code: string, from: number): number {
  let index = from;
  while (index < code.length && /\s/u.test(code[index] ?? '')) index += 1;
  return index;
}

/**
 * The text of a declaration without function bodies and comments. The bodies
 * have to be in the order in which they start, as the comments are.
 */
export function signatureText(
  source: MaskedSource,
  range: Range,
  bodies: Range[]
): string {
  const hidden = [
    ...rangesWithin(bodies, range),
    ...rangesWithin(source.comments, range),
  ].sort((left, right) => left.start - right.start);
  let cursor = range.start;
  let text = '';
  for (const part of hidden) {
    if (part.start < cursor) continue;
    text += source.text.slice(cursor, part.start);
    cursor = part.end;
  }
  text += source.text.slice(cursor, range.end);
  return text
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '')
    .join('\n');
}

/** The ranges inside of `outer`. They have to be in order of their start. */
function rangesWithin(ranges: Range[], outer: Range): Range[] {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((ranges[middle]?.start ?? Infinity) < outer.start) low = middle + 1;
    else high = middle;
  }
  const found: Range[] = [];
  for (; low < ranges.length; low += 1) {
    const range = ranges[low] as Range;
    if (range.start >= outer.end) break;
    if (range.end <= outer.end) found.push(range);
  }
  return found;
}

/** `#if`, `#else`, and the like. The second part is a condition that is off. */
const DIRECTIVE = /^#\s*(if|el|endif)[a-z]*\s*((?:0|false)\s*(?:\/|$))?/u;

type Branch = Range & {
  /** How many brackets are open after it, and the least on the way there. */
  depth: number;
  lowest: number;
  /** The last character of its code. */
  last: string;
  off: boolean;
};

/**
 * With `#if`, a file holds variants of its code. All branches stay when they
 * have whole declarations or statements. Otherwise only the first one does,
 * so that a declaration has one head, and its brackets match.
 */
export function resolveBranches(source: MaskedSource): MaskedSource {
  const { text, code, comments } = source;
  const dropped: Range[] = [];
  const groups: Array<{ before: string; branches: Branch[] }> = [];
  let index = 0;
  let last = '';
  const readTo = (end: number, branch?: Branch) => {
    for (; index < end; index += 1) {
      const char = code[index] ?? '';
      if (/\s/u.test(char)) continue;
      last = char;
      if (!branch) continue;
      branch.last = char;
      if ('([{'.includes(char)) branch.depth += 1;
      else if (')]}'.includes(char)) branch.depth -= 1;
      branch.lowest = Math.min(branch.lowest, branch.depth);
    }
    if (branch) branch.end = end;
  };
  for (const { start, end } of comments) {
    if (text[start] !== '#') continue;
    const [, word, never] = DIRECTIVE.exec(text.slice(start, end)) ?? [];
    if (!word) continue;
    const group = groups.at(-1);
    readTo(start, group?.branches.at(-1));
    index = end;
    if (word === 'if') groups.push({ before: last, branches: [] });
    if (word !== 'endif') {
      groups.at(-1)?.branches.push({
        start: end,
        end,
        depth: 0,
        lowest: 0,
        last: '',
        off: never !== undefined,
      });
    } else if (group) {
      groups.pop();
      let kept = group.branches.filter(({ off }) => !off);
      const whole = kept.every(
        (branch) =>
          branch.depth === 0 &&
          branch.lowest === 0 &&
          /^[,;}]?$/u.test(branch.last)
      );
      if (!whole || !/^[,;:{}]?$/u.test(group.before)) kept = kept.slice(0, 1);
      dropped.push(
        ...group.branches.filter((branch) => !kept.includes(branch))
      );
      const outer = groups.at(-1)?.branches.at(-1);
      const [first] = kept;
      if (outer && first) {
        outer.lowest = Math.min(outer.lowest, outer.depth + first.lowest);
        outer.depth += first.depth;
        outer.last = first.last || outer.last;
      }
    }
  }
  if (dropped.length === 0) return source;
  dropped.sort((left, right) => left.start - right.start);
  const kept: MaskedSource = { text, code: '', comments: [] };
  let copied = 0;
  let next = 0;
  for (const range of dropped) {
    // It is inside of the one before.
    if (range.end <= copied) continue;
    kept.code += code.slice(copied, range.start);
    kept.code += code.slice(range.start, range.end).replace(/[^\n]/g, ' ');
    copied = range.end;
    while ((comments[next]?.start ?? Infinity) < range.start) {
      kept.comments.push(comments[next++] as Range);
    }
    kept.comments.push({ start: range.start, end: range.end });
    while ((comments[next]?.end ?? Infinity) <= range.end) next += 1;
  }
  kept.code += code.slice(copied);
  kept.comments.push(...comments.slice(next));
  return kept;
}

/** The start of the documentation above a declaration, or the declaration. */
export function docReader({ text, code, comments }: MaskedSource) {
  let next = 0;
  return (start: number): number => {
    while ((comments[next]?.start ?? Infinity) < start) next += 1;
    let doc = start;
    let after = start;
    for (let index = next - 1; index >= 0; index -= 1) {
      const comment = comments[index] as Range;
      if (code.slice(comment.end, after).trim() !== '') break;
      after = comment.start;
      const mark = text.slice(comment.start, comment.start + 4);
      if (/^\/\*\*[^/]/u.test(mark)) return comment.start;
      if (/^\/\/\/(?!\/)/u.test(mark)) doc = comment.start;
      else if (doc !== start) break;
    }
    return doc;
  };
}
