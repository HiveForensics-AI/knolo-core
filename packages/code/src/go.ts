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

const NAME = '[\\p{L}_][\\p{L}\\p{Nd}_]*';
const DECLARED = new RegExp(`\\s*(?<name>${NAME})\\s*`, 'uy');
const VALUE_NAMES = new RegExp(`\\s*(${NAME}(?:\\s*,\\s*${NAME})*)`, 'uy');

/** Find the package-level declarations of a Go file. */
export function scanGoItems(text: string): SourceItem[] {
  const source = maskSource(text, readGoLiteral);
  const { code } = source;
  const items: SourceItem[] = [];
  const docStart = docReader(source);
  const add = (
    kind: SourceItem['kind'],
    name: string,
    from: number,
    end: number,
    options: { prefix?: string; body?: number | undefined } = {}
  ) => {
    const stop = from + code.slice(from, end).trimEnd().length;
    const { prefix = '', body } = options;
    const bodies = body === undefined ? [] : [{ start: body, end: stop }];
    const signature = signatureText(source, { start: from, end: stop }, bodies);
    items.push({
      kind,
      name,
      start: docStart(from),
      end: stop,
      signature: prefix + signature,
    });
  };

  const declaration = /\s*(?:;\s*)*(?<keyword>[\p{L}_]+)?/uy;
  let index = 0;
  while (index < code.length) {
    declaration.lastIndex = index;
    const match = declaration.exec(code);
    const keyword = match?.groups?.keyword ?? '';
    const after = index + (match?.[0].length ?? 0);
    const start = after - keyword.length;
    if (keyword === 'func') {
      let named = skipSpace(code, after);
      const receiver = code[named] === '(';
      if (receiver) named = closingEnd(code, named);
      DECLARED.lastIndex = named;
      const name = DECLARED.exec(code)?.groups?.name;
      const { end, body } = statementEnd(code, named, code.length, true);
      if (name)
        add(receiver ? 'method' : 'function', name, start, end, { body });
      index = end;
    } else if (keyword === 'type') {
      const group = groupOf(code, after);
      const specs = group ? specsOf(code, group) : [];
      if (!group) {
        specs.push({ start, end: statementEnd(code, after, code.length).end });
      }
      for (const spec of specs) {
        DECLARED.lastIndex = group ? spec.start : after;
        const name = DECLARED.exec(code)?.groups?.name;
        let next = DECLARED.lastIndex;
        // `type List[T any] = []T` is an alias too. `type Row [4]int` is not.
        if (code[next] === '[') next = skipSpace(code, closingEnd(code, next));
        const alias = code[next] === '=';
        // A defined type can have methods. An alias is only another name.
        if (!name || (alias && !isExported(name))) continue;
        add(alias ? 'export' : 'class', name, spec.start, spec.end, {
          prefix: group ? 'type ' : '',
        });
      }
      index = group?.end ?? specs[0]?.end ?? after;
    } else if (keyword === 'const' || keyword === 'var') {
      const group = groupOf(code, after);
      const end = group?.end ?? statementEnd(code, after, code.length).end;
      const specs = group ? specsOf(code, group) : [{ start: after, end }];
      // A group often enumerates values, so it stays one chunk.
      const name = specs
        .flatMap((spec) => {
          VALUE_NAMES.lastIndex = spec.start;
          return VALUE_NAMES.exec(code)?.[1]?.split(/\s*,\s*/u) ?? [];
        })
        .find(isExported);
      if (name) add('export', name, start, end);
      index = end;
    } else {
      index = Math.max(statementEnd(code, after, code.length).end, index + 1);
    }
  }
  return items;
}

function isExported(name: string): boolean {
  return /^\p{Lu}/u.test(name);
}

function skipSpace(code: string, from: number): number {
  let index = from;
  while (index < code.length && /\s/u.test(code[index] ?? '')) index += 1;
  return index;
}

/** The parentheses of `type (..)`, `const (..)`, or `var (..)`. */
function groupOf(code: string, after: number): Range | undefined {
  const open = skipSpace(code, after);
  if (code[open] !== '(') return undefined;
  return { start: open, end: closingEnd(code, open) };
}

function specsOf(code: string, group: Range): Range[] {
  const specs: Range[] = [];
  const limit = group.end - 1;
  let index = group.start + 1;
  while (index < limit) {
    const start = skipSpace(code, index);
    if (start >= limit) break;
    const { end } = statementEnd(code, start, limit);
    if (end > start) specs.push({ start, end });
    index = Math.max(end, start) + 1;
  }
  return specs;
}

/**
 * Find where a statement ends. Go ends it at a line break outside brackets,
 * unless the line stops in the middle, as after an operator. With `block`, the
 * first brace that belongs to no type in the signature is the body.
 */
function statementEnd(
  code: string,
  from: number,
  limit: number,
  block = false
): { end: number; body?: number } {
  let index = from;
  // The index after the last character that is not a space.
  let written = from;
  const isMidType = () =>
    OPEN_TYPE.test(code.slice(Math.max(from, written - 12), written));
  while (index < limit) {
    const char = code[index] ?? '';
    if (char === ';') return { end: index };
    if (char === '\n') {
      const last = code.slice(Math.max(from, written - 2), written);
      if (/[\p{L}\p{N}_)\]}"]$/u.test(last) && !isMidType()) {
        return { end: index };
      }
    }
    // A raw string can hold line breaks. Its text is blank here.
    if (char === '"') {
      index = code.indexOf('"', index + 1) + 1 || limit;
      written = index;
      continue;
    }
    if (char === '(' || char === '[' || char === '{') {
      const end = closingEnd(code, index);
      if (block && char === '{' && !isMidType()) return { end, body: index };
      index = end;
      written = end;
      continue;
    }
    index += 1;
    if (!/\s/u.test(char)) written = index;
  }
  return { end: limit };
}

const OPEN_TYPE = /(?<![\p{L}\p{N}_])(?:struct|interface|map|chan|func)$/u;

/** The start of the comment lines right above a declaration, or itself. */
function docReader({ text, comments }: MaskedSource) {
  let next = 0;
  return (start: number): number => {
    while ((comments[next]?.start ?? Infinity) < start) next += 1;
    let doc = start;
    for (let index = next - 1; index >= 0; index -= 1) {
      const comment = comments[index] as Range;
      const gap = text.slice(comment.end, doc);
      const line = text.slice(
        text.lastIndexOf('\n', comment.start - 1) + 1,
        comment.start
      );
      if (!/^[^\S\n]*\n?[^\S\n]*$/u.test(gap) || line.trim() !== '') break;
      doc = comment.start;
    }
    return doc;
  };
}

const readGoLiteral: LiteralReader = (text, index) => {
  const char = text[index];
  if (char === '"' || char === "'") {
    return { end: quotedEnd(text, index), comment: false };
  }
  if (char === '`') {
    const close = text.indexOf('`', index + 1);
    return { end: close < 0 ? text.length : close + 1, comment: false };
  }
  if (char !== '/') return undefined;
  const block = text[index + 1] === '*';
  if (!block && text[index + 1] !== '/') return undefined;
  const close = text.indexOf(block ? '*/' : '\n', index + 2);
  if (close < 0) return { end: text.length, comment: true };
  return { end: block ? close + 2 : close, comment: true };
};
