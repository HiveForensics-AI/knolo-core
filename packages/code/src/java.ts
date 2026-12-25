import {
  closingEnd,
  maskSource,
  quotedEnd,
  signatureText,
  skipSpace,
  type LiteralReader,
  type MaskedSource,
  type Range,
  type SourceItem,
} from './braces.js';

const NAME = '[\\p{L}\\p{Pc}\\p{Sc}][\\p{L}\\p{N}\\p{M}\\p{Pc}\\p{Sc}]*';
const ANNOTATION = new RegExp(
  `@\\s*(?!interface\\b)${NAME}(?:\\s*\\.\\s*${NAME})*`,
  'uy'
);
const MODIFIER =
  /(?:public|protected|private|static|final|abstract|default|sealed|non-sealed|strictfp|synchronized|native|transient|volatile)\b/uy;
const TYPE = new RegExp(
  `(?<keyword>class|interface|enum|@\\s*interface|record)\\s+(?<name>${NAME})\\s*(?=(?<next>[^]))`,
  'uy'
);
const LAST_NAME = new RegExp(`(${NAME})\\s*$`, 'u');

/** Find the types of a Java file, and their constructors and methods. */
export function scanJavaItems(text: string): SourceItem[] {
  const source = maskSource(text, readJavaLiteral);
  const { code } = source;
  const found: Array<Omit<SourceItem, 'signature'> & { head: number }> = [];
  const bodies: Range[] = [];
  const docStart = docReader(source);

  const scanMembers = (from: number, limit: number, inType: boolean) => {
    let index = from;
    while (index < limit) {
      const start = skipSpace(code, index);
      if (start >= limit) return;
      const at = skipModifiers(code, start);
      TYPE.lastIndex = at;
      const type = TYPE.exec(code)?.groups;
      // `record` is a keyword only in front of a record.
      if (
        type &&
        (type.keyword !== 'record' || /[(<]/u.test(type.next ?? ''))
      ) {
        const { end, body = end } = memberEnd(code, TYPE.lastIndex, limit);
        found.push({
          kind: 'class',
          name: type.name ?? '',
          start: docStart(start),
          end,
          head: start,
        });
        let members = body + 1;
        if (type.keyword === 'enum') {
          const constants = constantsEnd(code, members, end);
          bodies.push(...constants.blocks);
          members = constants.end;
        }
        scanMembers(members, end - 1, true);
        index = Math.max(end, start + 1);
        continue;
      }
      const { end, body, parameters, blocks } = memberEnd(code, at, limit);
      const name = LAST_NAME.exec(
        code.slice(at, parameters ?? (inType ? body : undefined) ?? at)
      )?.[1];
      if (name) {
        const kind = inType ? 'method' : 'function';
        found.push({ kind, name, start: docStart(start), end, head: start });
        if (body !== undefined) bodies.push({ start: body, end });
      } else {
        bodies.push(...(body === undefined ? blocks : [{ start, end }]));
      }
      index = Math.max(end, start + 1);
    }
  };
  scanMembers(0, code.length, false);
  return found.map(({ head, ...item }) => ({
    ...item,
    signature: signatureText(source, { start: head, end: item.end }, bodies),
  }));
}

/** Skip the annotations and modifiers in front of a declaration. */
function skipModifiers(code: string, from: number): number {
  let index = from;
  for (;;) {
    const end = annotationEnd(code, index) ?? wordEnd(MODIFIER, code, index);
    if (end === undefined) return index;
    index = skipSpace(code, end);
  }
}

function annotationEnd(code: string, from: number): number | undefined {
  const end = wordEnd(ANNOTATION, code, from);
  if (end === undefined) return undefined;
  const open = skipSpace(code, end);
  return code[open] === '(' ? closingEnd(code, open) : end;
}

function wordEnd(
  pattern: RegExp,
  code: string,
  from: number
): number | undefined {
  pattern.lastIndex = from;
  return pattern.test(code) ? pattern.lastIndex : undefined;
}

/**
 * Find where a member ends, its parameters, and its body. In a value, as after
 * `=`, braces are no body. They are returned in `blocks`.
 */
function memberEnd(
  code: string,
  from: number,
  limit: number
): { end: number; parameters?: number; body?: number; blocks: Range[] } {
  const blocks: Range[] = [];
  let parameters: number | undefined;
  let isValue = false;
  let index = from;
  while (index < limit) {
    const char = code[index] ?? '';
    if (char === ';') return { end: index + 1, parameters, blocks };
    if (char === '=') isValue = true;
    // The default of an annotation member.
    if (char === 'd' && parameters !== undefined)
      isValue ||= /^default\b/u.test(code.slice(index, index + 8));
    if (char === '@' && !isValue) {
      index = annotationEnd(code, index) ?? index + 1;
    } else if (char === '(' || char === '[' || char === '{') {
      const end = closingEnd(code, index);
      if (char === '(' && !isValue) parameters ??= index;
      if (char === '{') {
        if (!isValue) return { end, parameters, body: index, blocks };
        blocks.push({ start: index, end });
      }
      index = end;
    } else {
      index += 1;
    }
  }
  return { end: limit, parameters, blocks };
}

/** Find where the constants of an enum end, and the bodies they have. */
function constantsEnd(
  code: string,
  from: number,
  limit: number
): { end: number; blocks: Range[] } {
  const blocks: Range[] = [];
  let index = from;
  while (index < limit && code[index] !== ';') {
    const char = code[index] ?? '';
    const end = '([{'.includes(char) ? closingEnd(code, index) : index + 1;
    if (char === '{') blocks.push({ start: index, end });
    index = end;
  }
  return { end: Math.min(index + 1, limit), blocks };
}

/** The start of the documentation above a declaration, or the declaration. */
function docReader({ text, code, comments }: MaskedSource) {
  let next = 0;
  return (start: number): number => {
    while ((comments[next]?.start ?? Infinity) < start) next += 1;
    let doc = start;
    for (let index = next - 1; index >= 0; index -= 1) {
      const comment = comments[index] as Range;
      if (code.slice(comment.end, start).trim() !== '') break;
      const mark = text.slice(comment.start, comment.start + 4);
      if (/^\/\*\*[^/]/u.test(mark)) return comment.start;
      if (/^\/\/\/(?!\/)/u.test(mark)) doc = comment.start;
      else if (doc !== start) break;
    }
    return doc;
  };
}

const readJavaLiteral: LiteralReader = (text, index) => {
  if (text.startsWith('"""', index)) {
    let end = index + 3;
    while (end < text.length && !text.startsWith('"""', end)) {
      end += text[end] === '\\' ? 2 : 1;
    }
    return { end: Math.min(end + 3, text.length), comment: false };
  }
  const char = text[index];
  if (char === '"' || char === "'") {
    return { end: quotedEnd(text, index), comment: false };
  }
  if (char !== '/') return undefined;
  const block = text[index + 1] === '*';
  if (!block && text[index + 1] !== '/') return undefined;
  const close = text.indexOf(block ? '*/' : '\n', index + 2);
  if (close < 0) return { end: text.length, comment: true };
  return { end: block ? close + 2 : close, comment: true };
};
