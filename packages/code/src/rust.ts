import {
  closingEnd,
  maskSource,
  quotedEnd,
  signatureText,
  type LiteralReader,
  type MaskedSource,
  type Range,
  type SourceItem,
} from './braces.js';

const IDENTIFIER = '[\\p{L}\\p{Nl}_][\\p{L}\\p{M}\\p{N}\\p{Pc}]*';
const name = (group: string) => `(?:r#)?(?<${group}>${IDENTIFIER})`;
const ITEM = new RegExp(
  '(?<visible>pub\\b\\s*(?:\\([^)]*\\)\\s*)?)?(?:' +
    [
      '(?:(?:default|const|async|gen|unsafe|safe|extern(?:\\s*"[^"]*")?)\\s+)*' +
        `fn\\s+${name('fn')}`,
      '(?:(?:unsafe|auto|const)\\s+)*(?<type>struct|enum|union|trait)\\s+' +
        `${name('typeName')}(?=\\s*[<({:;]|\\s+where\\b)`,
      '(?:(?:default|unsafe)\\s+)*(?<impl>impl)\\b',
      '(?:(?:unsafe|safe)\\s+)?(?<value>const|static|type)\\s+(?:mut\\s+)?' +
        `${name('valueName')}(?=\\s*[:=<])`,
      `(?:macro_rules\\s*!\\s*|macro\\s+)${name('macro')}(?=\\s*[({[])`,
    ].join('|') +
    ')',
  'uy'
);
const TYPE_PREFIX = new RegExp(
  `^(?:\\s|[&*[(<]|'${IDENTIFIER}|(?:mut|const|dyn)\\b)+`,
  'u'
);
const TYPE_PATH = new RegExp(
  `^(?:::)?(?:(?:r#)?${IDENTIFIER}\\s*::\\s*)*${name('last')}`,
  'u'
);

/** Find the items of a Rust file, also those nested in functions and modules. */
export function scanRustItems(text: string): SourceItem[] {
  const source = maskSource(text, readRustLiteral);
  const { code } = source;
  const found: Array<Omit<SourceItem, 'signature'> & { head: number }> = [];
  const bodies: Range[] = [];
  const blocks: Array<{ end: number; methods: boolean }> = [];
  const attributes = attributeReader(source);
  let index = 0;
  while (index < code.length) {
    while (blocks.length > 0 && index >= (blocks.at(-1)?.end ?? 0)) {
      blocks.pop();
    }
    const { start, head } = attributes(index);
    ITEM.lastIndex = head;
    const match = ITEM.exec(code);
    if (!match) {
      // Not an item. The next one can only start after one of these.
      index = head;
      while (index < code.length && !';{}'.includes(code[index] ?? '')) {
        index += 1;
      }
      index += 1;
      continue;
    }
    const { visible, fn, type, typeName, impl, value, valueName, macro } =
      match.groups ?? {};
    const after = head + match[0].length;
    const inMethods = blocks.at(-1)?.methods ?? false;
    const { end, body } = macro
      ? { end: macroEnd(code, after), body: undefined }
      : value
        ? { end: valueEnd(code, after), body: undefined }
        : declarationEnd(code, after);
    const add = (kind: SourceItem['kind'], name = '') =>
      found.push({ kind, name, start, end, head });
    if (fn) add(inMethods ? 'method' : 'function', fn);
    else if (type) add('class', typeName);
    else if (impl) add('class', implName(code.slice(after, body ?? end)));
    else if (macro) add('function', macro);
    else if (visible && !inMethods) add('export', valueName);
    if (fn && body !== undefined) bodies.push({ start: body, end });
    if (macro) bodies.push({ start: skipSpace(code, after), end });
    // Fields hold no items, and a macro body is a template.
    if (body !== undefined && (fn || impl || type === 'trait')) {
      blocks.push({ end, methods: !fn });
      index = body + 1;
    } else if (value) {
      // `const _: () = { .. }` can hold items.
      blocks.push({ end, methods: false });
      index = after;
    } else {
      index = end;
    }
  }
  return found.map(({ head, ...item }) => ({
    ...item,
    signature: signatureText(source, { start: head, end: item.end }, bodies),
  }));
}

/**
 * Skip the attributes before an item. `head` is where its code starts, and
 * `start` is where its first attribute or doc comment starts.
 */
function attributeReader({ text, code, comments }: MaskedSource) {
  const docs = comments.filter(({ start }) =>
    /^(?:\/\/\/(?!\/)|\/\*\*(?![*/]))/u.test(text.slice(start, start + 4))
  );
  let nextDoc = 0;
  return (from: number): { start: number; head: number } => {
    let head = skipSpace(code, from);
    let start = head;
    let after = from;
    while (code[head] === '#') {
      const inner = code[head + 1] === '!';
      const open = skipSpace(code, head + (inner ? 2 : 1));
      if (code[open] !== '[') break;
      const end = closingEnd(code, open);
      head = skipSpace(code, end);
      // An attribute such as `#![allow(..)]` belongs to the block around it.
      if (!inner) continue;
      start = head;
      after = end;
    }
    while ((docs[nextDoc]?.start ?? Infinity) < after) nextDoc += 1;
    const doc = docs[nextDoc]?.start ?? Infinity;
    return { start: Math.min(start, doc), head };
  };
}

function skipSpace(code: string, from: number): number {
  let index = from;
  while (index < code.length && /\s/u.test(code[index] ?? '')) index += 1;
  return index;
}

/** Find the `;` or the block that ends an item, after its name. */
function declarationEnd(
  code: string,
  from: number
): { end: number; body?: number } {
  let angles = 0;
  let index = from;
  while (index < code.length) {
    const char = code[index];
    if (char === '<') angles += 1;
    // The arrow of `Fn() -> T` closes nothing.
    else if (char === '>' && code[index - 1] !== '-') angles -= 1;
    else if (char === ';') return { end: index + 1 };
    // Only a macro has an item without an end. Stay in the block around it.
    else if (char === '}') return { end: index };
    else if (char === '(' || char === '[' || char === '{') {
      const end = closingEnd(code, index);
      // A block between angle brackets is a const generic argument.
      if (char === '{' && angles <= 0) return { end, body: index };
      index = end;
      continue;
    }
    index += 1;
  }
  return { end: code.length };
}

function valueEnd(code: string, from: number): number {
  let index = from;
  while (index < code.length && !';}'.includes(code[index] ?? '')) {
    index = '([{'.includes(code[index] ?? '')
      ? closingEnd(code, index)
      : index + 1;
  }
  return code[index] === ';' ? index + 1 : index;
}

function macroEnd(code: string, from: number): number {
  const open = skipSpace(code, from);
  const end = closingEnd(code, open);
  const next = skipSpace(code, end);
  // `macro name($x:ty) { .. }` has a second part, `macro_rules! n (..);` a `;`.
  if (code[open] === '(' && code[next] === '{') return closingEnd(code, next);
  return code[open] !== '{' && code[next] === ';' ? next + 1 : end;
}

/** The name of the type in `impl<..> Trait<..> for Type<..> where ..`. */
function implName(header: string): string {
  let angles = 0;
  let type = 0;
  let end = header.length;
  for (const match of header.matchAll(
    /->|[<>]|\b(?:for\b(?!\s*<)|where\b)/gu
  )) {
    const [token] = match;
    if (token === '<') angles += 1;
    else if (token === '>') {
      angles -= 1;
      // The generics right after `impl`.
      if (angles === 0 && type === 0 && /^\s*</u.test(header)) {
        type = match.index + 1;
      }
    } else if (angles === 0 && token === 'for') type = match.index + 3;
    else if (angles === 0 && token === 'where') {
      end = match.index;
      break;
    }
  }
  const path = header
    .slice(type, end)
    .replace(/^\s*!/u, '')
    .replace(TYPE_PREFIX, '');
  return TYPE_PATH.exec(path)?.groups?.last ?? '';
}

const RAW_STRING = /r(#*)"/uy;

const readRustLiteral: LiteralReader = (text, index) => {
  const char = text[index];
  const next = text[index + 1];
  if (char === '"') return { end: quotedEnd(text, index), comment: false };
  if (
    (char === '/' && next === '/') ||
    (index === 0 && /^#!(?!\s*\[)/u.test(text))
  ) {
    const end = text.indexOf('\n', index);
    return { end: end < 0 ? text.length : end, comment: true };
  }
  if (char === '/' && next === '*') {
    return { end: blockCommentEnd(text, index), comment: true };
  }
  if (char === "'") {
    // `'a'` and `'\n'` are characters. `'a` alone is a lifetime.
    const size = (text.codePointAt(index + 1) ?? 0) > 0xffff ? 2 : 1;
    if (next === '\\') return { end: quotedEnd(text, index), comment: false };
    if (next !== "'" && text[index + 1 + size] === "'") {
      return { end: index + size + 2, comment: false };
    }
    return undefined;
  }
  if (char === 'r' && (next === '"' || next === '#')) {
    // `br".."` and `cr".."` are raw strings too. Any other letter before the
    // `r` makes it the end of a name.
    const before = text.slice(Math.max(0, index - 3), index);
    if (
      /[\p{L}\p{N}_]$/u.test(before) &&
      !/(?<![\p{L}\p{N}_])[bc]$/u.test(before)
    )
      return undefined;
    RAW_STRING.lastIndex = index;
    const hashes = RAW_STRING.exec(text)?.[1];
    if (hashes === undefined) return undefined;
    const close = text.indexOf(`"${hashes}`, index + hashes.length + 2);
    return {
      end: close < 0 ? text.length : close + 1 + hashes.length,
      comment: false,
    };
  }
  return undefined;
};

/** Rust block comments nest. */
function blockCommentEnd(text: string, start: number): number {
  const edge = /\/\*|\*\//gu;
  edge.lastIndex = start;
  let depth = 0;
  for (let match = edge.exec(text); match; match = edge.exec(text)) {
    depth += match[0] === '/*' ? 1 : -1;
    if (depth === 0) return edge.lastIndex;
  }
  return text.length;
}
