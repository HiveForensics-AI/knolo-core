import {
  closingEnd,
  docReader,
  findOutside,
  maskSource,
  matchEnd,
  quotedEnd,
  resolveBranches,
  signatureText,
  skipSpace,
  type LiteralReader,
  type Range,
  type SourceItem,
} from './braces.js';

const NAME = '[\\p{L}\\p{Nl}_][\\p{L}\\p{N}\\p{M}\\p{Pc}]*';
const WORD = new RegExp(`@?(${NAME})`, 'uy');
const MODIFIER =
  /(?:public|protected|private|internal|static|abstract|sealed|virtual|override|readonly|ref|partial|async|unsafe|extern|new|volatile|required|const|file|closed)\b/uy;
const GLOBAL_ATTRIBUTE = /\[\s*(?:assembly|module)\s*:/uy;
const NAMESPACE = /namespace\s[^{;]*[{;]/uy;
const EXTENSION = /extension\s*(?=[<(])/uy;
const TYPE = new RegExp(
  `(?<keyword>class|struct|interface|enum)\\s+@?(?<name>${NAME})`,
  'uy'
);
// These two are names, except in front of a declaration.
const RECORD = new RegExp(
  '(?<keyword>record|union)\\s+(?:(?:class|struct)\\s+)?' +
    `@?(?<name>${NAME})\\s*(?=[<({:;]|where\\b)`,
  'uy'
);
const DELEGATE = /delegate\s+(?![\s*])/uy;
const OPERATOR = /operator\b\s*(?:checked\s+)?[-+!~*/%&|^<>=]*/uy;
/** The words of a statement that can stand before a block, or before a call. */
const STATEMENT =
  /^(?:if|else|for|foreach|while|switch|using|lock|catch|when|return|throw|await|yield)\b/u;

/** Find the types of a C# file, and their methods and properties with code. */
export function scanCSharpItems(text: string): SourceItem[] {
  const source = resolveBranches(maskSource(text, readCSharpLiteral));
  const { code } = source;
  const found: Array<Omit<SourceItem, 'signature'> & { head: number }> = [];
  const bodies: Range[] = [];
  const docStart = docReader(source);
  // The blocks around `index`. One without a type is a namespace.
  const blocks: Array<{ inType: boolean; type?: Range | undefined }> = [];
  let index = skipSpace(code, 0);
  for (; index < code.length; index = skipSpace(code, index)) {
    const head = index;
    if (code[head] === '}') {
      index = head + 1;
      const type = blocks.pop()?.type;
      if (type) type.end = index;
      continue;
    }
    // An attribute of the assembly belongs to no declaration.
    if (matchEnd(GLOBAL_ATTRIBUTE, code, head)) {
      index = closingEnd(code, head);
      continue;
    }
    const add = (kind: SourceItem['kind'], name: string, end: number) => {
      const item = { kind, name, start: docStart(head), end, head };
      found.push(item);
      return item;
    };
    const inType = blocks.at(-1)?.inType ?? false;
    const at = skipModifiers(code, head);
    const namespaceEnd = matchEnd(NAMESPACE, code, at);
    if (namespaceEnd !== undefined) {
      if (code[namespaceEnd - 1] === '{') blocks.push({ inType: false });
      index = namespaceEnd;
      continue;
    }
    TYPE.lastIndex = at;
    RECORD.lastIndex = at;
    const { keyword, name = '' } =
      (TYPE.exec(code) ?? RECORD.exec(code))?.groups ?? {};
    if (keyword || (inType && matchEnd(EXTENSION, code, at) !== undefined)) {
      const open = findOutside(code, at, '{;}');
      const hasMembers = code[open] === '{' && keyword !== 'enum';
      index = hasMembers ? open + 1 : statementEnd(code, open);
      const type = keyword
        ? add('class', name, hasMembers ? code.length : index)
        : undefined;
      if (hasMembers) blocks.push({ inType: true, type });
      continue;
    }
    const delegate = matchEnd(DELEGATE, code, at);
    const member = readMember(code, delegate ?? at);
    index = Math.max(member.end, head + 1);
    for (const range of member.hidden) bodies.push(range);
    if (member.name === undefined) continue;
    if (delegate !== undefined) add('class', member.name, index);
    else if (inType) add('method', member.name, index);
    else if (member.isFunction) add('function', member.name, index);
  }
  return found.map(({ head, ...item }) => ({
    ...item,
    signature: signatureText(source, { start: head, end: item.end }, bodies),
  }));
}

/** Skip the attributes and modifiers in front of a declaration. */
function skipModifiers(code: string, from: number): number {
  let index = from;
  for (;;) {
    const end =
      code[index] === '['
        ? closingEnd(code, index)
        : matchEnd(MODIFIER, code, index);
    if (end === undefined) return index;
    index = skipSpace(code, end);
  }
}

type Member = {
  end: number;
  /** Set for a method, and for a property with code. */
  name?: string | undefined;
  /** Whether it is a function when it stands outside a type. */
  isFunction?: boolean;
  /** The body, or the blocks in a value. */
  hidden: Range[];
};

/** Read a member of a type, or a statement, from after its modifiers. */
function readMember(code: string, from: number): Member {
  let index = from;
  // The last word, and the one in front of the parameters.
  let word: { text: string; start: number } | undefined;
  let method: typeof word;
  const withBody = (body: number, end: number): Member => {
    const type = method && code.slice(from, method.start).trim();
    return {
      end,
      name: (method ?? word)?.text,
      isFunction:
        !!type && !STATEMENT.test(type) && !STATEMENT.test(method?.text ?? ''),
      hidden: [{ start: body, end }],
    };
  };
  const readValue = (): Member => {
    const end = statementEnd(code, findOutside(code, index, ';}'));
    const hidden: Range[] = [];
    for (const { index: at } of code.slice(index, end).matchAll(/\{/gu)) {
      const start = index + at;
      if (start < (hidden.at(-1)?.end ?? 0)) continue;
      hidden.push({ start, end: closingEnd(code, start) });
    }
    return { end, hidden };
  };
  while (index < code.length) {
    const char = code[index] as string;
    if (char === ';' || char === '}') {
      const end = statementEnd(code, index);
      return { end, name: method?.text, hidden: [] };
    }
    if (char === '=') {
      if (code[index + 1] !== '>') return readValue();
      return withBody(
        index,
        statementEnd(code, findOutside(code, index, ';}'))
      );
    }
    if (char === '{') {
      const end = closingEnd(code, index);
      const member =
        method || /=>|\{/u.test(code.slice(index + 1, end))
          ? withBody(index, end)
          : { end, hidden: [] };
      if (method) return member;
      // A property can have a value after its accessors.
      index = skipSpace(code, end);
      if (code[index] !== '=') return member;
      const { end: valueEnd, hidden } = readValue();
      return { ...member, end: valueEnd, hidden: member.hidden.concat(hidden) };
    }
    if (char === '<') {
      index = typeArgumentsEnd(code, index);
      continue;
    }
    if (char === '(' || char === '[') {
      // Without a name in front, `(` starts a tuple type.
      if (char === '(') method ??= word;
      index = closingEnd(code, index);
      continue;
    }
    const operator = method ? undefined : matchEnd(OPERATOR, code, index);
    if (operator !== undefined) {
      method = { text: 'operator', start: index };
      index = operator;
      continue;
    }
    WORD.lastIndex = index;
    const text = WORD.exec(code)?.[1];
    if (text !== undefined) word = { text, start: index };
    index = text === undefined ? index + 1 : WORD.lastIndex;
  }
  return { end: code.length, hidden: [] };
}

/** The index after the `;` or the block at `at`. */
function statementEnd(code: string, at: number): number {
  if (code[at] === '{') return closingEnd(code, at);
  return code[at] === ';' ? at + 1 : at;
}

function typeArgumentsEnd(code: string, from: number): number {
  let depth = 0;
  let index = from;
  while (index < code.length && !'{;}'.includes(code[index] ?? '')) {
    const char = code[index] ?? '';
    index = '(['.includes(char) ? closingEnd(code, index) : index + 1;
    if (char === '<') depth += 1;
    else if (char === '>') depth -= 1;
    if (depth === 0) break;
  }
  return index;
}

const readCSharpLiteral: LiteralReader = (text, index) => {
  const char = text[index] ?? '';
  // A directive, such as `#region`, can hold any text.
  if (char === '#' || (char === '/' && text[index + 1] === '/')) {
    const end = text.indexOf('\n', index);
    return { end: end < 0 ? text.length : end, comment: true };
  }
  if (char === '/' && text[index + 1] === '*') {
    const close = text.indexOf('*/', index + 2);
    return { end: close < 0 ? text.length : close + 2, comment: true };
  }
  if (char === "'") {
    return { end: quotedEnd(text, index, true), comment: false };
  }
  if (!'"$@'.includes(char)) return undefined;
  const end = stringEnd(text, index);
  return end === index ? undefined : { end, comment: false };
};

const STRING_START = /([$@]{0,20})("+)/uy;

/** The end of a string, or `from`. Code in an interpolated one can hold more. */
function stringEnd(text: string, from: number): number {
  const strings: Array<{
    kind: 'regular' | 'verbatim' | 'raw';
    quotes: string;
    /** How many braces start code in this string. In a plain one none do. */
    braces: number;
    /** How many braces are open in that code. */
    depth: number;
  }> = [];
  let index = from;
  while (index < text.length) {
    const char = text[index] ?? '';
    const string = strings.at(-1);
    if (!string || string.depth > 0) {
      STRING_START.lastIndex = index;
      const [, prefix = '', run = ''] = STRING_START.exec(text) ?? [];
      if (run) {
        const verbatim = prefix.includes('@');
        const raw = !verbatim && run.length > 2;
        const quotes = raw ? run : '"';
        strings.push({
          kind: raw ? 'raw' : verbatim ? 'verbatim' : 'regular',
          quotes,
          braces: prefix.replace('@', '').length,
          depth: 0,
        });
        index += prefix.length + quotes.length;
        continue;
      }
      if (!string) return from;
      if (char === "'") {
        index = quotedEnd(text, index, true);
        continue;
      }
      if (char === '{') string.depth += 1;
      if (char === '}') string.depth -= 1;
      index += string.depth === 0 ? string.braces : 1;
      continue;
    }
    const { kind, quotes, braces } = string;
    if (text.startsWith(quotes, index)) {
      const escaped = kind === 'verbatim' && text[index + 1] === '"';
      index += escaped ? 2 : quotes.length;
      if (escaped) continue;
      strings.pop();
      if (strings.length === 0) return index;
    } else if (kind === 'regular' && char === '\n') {
      return index;
    } else if (char === '{' && braces > 0) {
      let size = 1;
      while (text[index + size] === '{') size += 1;
      // `{{` is a brace in the text, but not in a raw string.
      if (kind === 'raw' ? size >= braces : size % 2 === 1) string.depth = 1;
      index += size;
    } else {
      index += kind === 'regular' && char === '\\' ? 2 : 1;
    }
  }
  return text.length;
}
