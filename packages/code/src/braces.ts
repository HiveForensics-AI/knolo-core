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
    code += comment ? blank : `"${blank.slice(1, -1)}"`;
    if (comment) comments.push({ start: index, end });
    index = end;
    copied = end;
  }
  return { text, code: code + text.slice(copied), comments };
}

/** The index after the escaped literal whose opening quote is at `start`. */
export function quotedEnd(text: string, start: number): number {
  const quote = text[start];
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === quote) return index + 1;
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

/** The index of the next character that is not a space. */
export function skipSpace(code: string, from: number): number {
  let index = from;
  while (index < code.length && /\s/u.test(code[index] ?? '')) index += 1;
  return index;
}

/** The text of a declaration without function bodies and comments. */
export function signatureText(
  source: MaskedSource,
  range: Range,
  bodies: Range[]
): string {
  const hidden = [...bodies, ...source.comments]
    .filter((part) => part.start >= range.start && part.end <= range.end)
    .sort((left, right) => left.start - right.start);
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
