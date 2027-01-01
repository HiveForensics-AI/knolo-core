export const CUDA_CHUNKER = 'cuda-kernel-v1';

export function isCudaSource(filePath: string): boolean {
  return filePath.endsWith('.cu') || filePath.endsWith('.cuh');
}

type Token = { value: string; offset: number; line: number; macro: boolean };
type HeaderToken = Token & { args?: string[] };

// Keep original offsets, including CRLF. Neither comments nor literals can
// introduce a keyword or close a kernel body.
function* tokens(text: string): Generator<Token> {
  const pattern =
    /\\\r?\n|\n|\/[*/]|(?:u8?|U|L)?R"([^\s()\\]{0,16})\(|[A-Za-z_]\w*|\d[\w']*|\S/gu;
  const directive = /[ \t]*(define|undef)[ \t]+([A-Za-z_]\w*)(\()?/uy;
  const macros = new Set<string>();
  let skipping = '';
  let line = 1;
  let newline = text.indexOf('\n');
  let match;
  while ((match = pattern.exec(text))) {
    const [value, rawDelimiter] = match;
    // A line splice continues the current comment or directive. Still
    // consume literals and block comments that start within a directive.
    if (value === '\n') {
      skipping = '';
      continue;
    }
    if (skipping === '//' || value.endsWith('\n')) continue;
    if (value === '#' && !skipping) {
      // Only remember locally declared function-like macros. Do not expand
      // their replacements or look for definitions in included headers.
      directive.lastIndex = pattern.lastIndex;
      const declaration = directive.exec(text);
      if (declaration) {
        const [, action, name, call] = declaration;
        if (action === 'define' && call) macros.add(name);
        else macros.delete(name);
      }
    }
    if (value === '//' || value === '#') {
      skipping = value;
      continue;
    }
    if (value === '/*' || rawDelimiter !== undefined) {
      const close = value === '/*' ? '*/' : ')' + rawDelimiter + '"';
      const end = text.indexOf(close, pattern.lastIndex);
      if (end === -1) return;
      pattern.lastIndex = end + close.length;
      continue;
    }
    if (value === '"' || value === "'") {
      while (pattern.lastIndex < text.length) {
        const char = text[pattern.lastIndex++];
        if (char === value) break;
        if (char === '\\') pattern.lastIndex++;
      }
      continue;
    }
    if (skipping) continue;
    while (newline !== -1 && newline < match.index) {
      line++;
      newline = text.indexOf('\n', newline + 1);
    }
    yield { value, offset: match.index, line, macro: macros.has(value) };
  }
}

const IDENTIFIER = /^[A-Za-z_]\w*$/u;
const ATTRIBUTE = /^__(launch_bounds|cluster_dims|maxnreg|attribute|align)__$/u;

const BUILTIN =
  /^(?:void|bool|char|int|short|long|float|double|signed|unsigned)$/u;

// A visible parameter declaration or empty list is stronger evidence than
// a bare type name, which could itself be a launch-bound argument.
function parameterRank(args: string[], types: Set<string>): number {
  const [first = '', next = '', third = ''] = args;
  // A qualified constant like Config::threads can be a macro argument.
  // Do not prefer it over a parameter, even an unnamed CUDA vector.
  if (next === ':' && third === ':' && args[4] === ')') return 2;
  if (
    BUILTIN.test(first) ||
    /^(?:u?(?:char|short|int|long|longlong)|float|double)[1-4]$/u.test(first) ||
    types.has(first) ||
    [')', ':', '['].includes(first)
  ) {
    return 3;
  }
  if (!IDENTIFIER.test(first)) return 0;
  if (next === '*') return /^\d/u.test(third) ? 0 : 3;
  if (IDENTIFIER.test(next) || ['&', '<', ':'].includes(next)) return 3;
  return next === ')' ? 2 : 1;
}

function kernelName(header: HeaderToken[]): string | undefined {
  const global = header.findIndex(({ value }) => value === '__global__');
  if (global === -1) return;
  let returnsVoid = header[global - 1]?.value === 'void';
  let name = '';
  let declarator: string | undefined;
  let best = 0;
  let angles = 0;
  const types = new Set<string>();
  for (let i = 1; i < global; i++) {
    if (['typename', 'class'].includes(header[i - 1].value)) {
      types.add(header[i].value);
    }
  }
  for (let i = global + 1; i < header.length; i++) {
    const { value } = header[i];
    if (!returnsVoid) {
      returnsVoid = value === 'void';
      continue;
    }
    // Skip template arguments in explicit specializations like add<float>.
    if (value === '<') angles++;
    else if (value === '>' && angles > 0) angles--;
    else if (angles === 0) {
      if (value === 'requires' || value === 'noexcept' || value === 'throw')
        break;
      if (value === '(' && IDENTIFIER.test(name) && !ATTRIBUTE.test(name)) {
        const rank = parameterRank(header[i].args ?? [], types);
        if (rank > best) {
          best = rank;
          declarator = name;
        } else if (rank === best) {
          // left(T) right(U) needs a preprocessor to tell which is the
          // function. Leave out a tied candidate instead of citing either.
          declarator = undefined;
        }
      }
      name = value;
    }
  }
  return declarator;
}

// Lexical scan for named __global__ void definitions. Do not expand macros,
// interpret conditional compilation or treat a kernel launch as a definition.
export function* cudaKernels(text: string) {
  const header: HeaderToken[] = [];
  let args: string[] = [];
  let parens = 0;
  let body:
    { start: Token; name: string; open: number; depth: number } | undefined;
  for (const token of tokens(text)) {
    const { value, offset, line } = token;
    if (body) {
      if (value === '{') body.depth++;
      if (value === '}' && --body.depth === 0) {
        yield {
          name: body.name,
          start: body.start.line,
          end: line,
          signature: text.slice(body.start.offset, body.open).trimEnd(),
          text: text.slice(body.start.offset, offset + 1),
        };
        body = undefined;
      }
      continue;
    }

    // Save just enough of each outer group to distinguish BOUNDS(128)
    // from add(int *x), even when the macro comes from another file.
    if (parens === 1 && args.length < 5) args.push(value);
    if (value === '(') {
      if (parens++ === 0) {
        args = [];
        const previous = header.at(-1);
        // A standalone invocation like DECLARE(host) can end a declaration
        // without a visible semicolon. Start the next header after it.
        const standalone =
          header.length === 1 && !ATTRIBUTE.test(header[0].value);
        if (previous?.macro || standalone) header.pop();
        else header.push({ ...token, args });
      }
      continue;
    }
    if (value === ')' && parens > 0) {
      parens--;
      continue;
    }
    if (parens > 0) continue;
    if (value === '{') {
      const name = kernelName(header);
      if (name) body = { start: header[0], name, open: offset, depth: 1 };
    }
    if (value === '{' || value === '}' || value === ';') header.length = 0;
    else header.push(token);
  }
}
