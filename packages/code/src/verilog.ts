// A source outline, not an elaborator. Never resolve includes or expand macros.
type Token = { value: string; offset: number; line: number };

function tokenize(text: string): Token[] {
  const result: Token[] = [];
  // Consume comments, quoted strings and escaped identifiers as single tokens.
  const lexer =
    /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\]|\\[\s\S])*(?:"|$)|\\\S+|\x60[\w$]+|[\w$]+|[;:()[\]{}]/gu;
  let line = 1;
  let cursor = 0;
  let skipUntil = 0;
  let macroName = false;
  for (const match of text.matchAll(lexer)) {
    const value = match[0];
    if (match.index < skipUntil) continue;
    if (value.startsWith('/') || value.startsWith('"')) continue;
    if (macroName) {
      macroName = false;
      continue;
    }
    if (/^\x60(?:ifdef|ifndef|elsif|undef)$/u.test(value)) {
      macroName = true;
      continue;
    }
    // Keep lexing through definitions so a block comment can outlive the macro.
    if (value === '\x60define') {
      skipUntil = match.index;
      do {
        const newline = text.indexOf('\n', skipUntil);
        if (newline < 0) return result;
        skipUntil = newline + 1;
      } while (
        text[skipUntil - 2] === '\\' ||
        text.startsWith('\\\r\n', skipUntil - 3)
      );
      continue;
    }
    while (cursor < match.index) {
      if (text[cursor++] === '\n') line++;
    }
    result.push({ value, offset: match.index, line });
  }
  return result;
}

function isName(token: Token | undefined): token is Token {
  return !!token && /^(?:[A-Za-z_][\w$]*|\\\S+)$/u.test(token.value);
}

export function verilogModules(source: string) {
  const tokens = tokenize(source);
  const modules = [];
  let start: Token | undefined;
  let name: Token | undefined;
  let headerEnd = 0;
  let depth = 0;
  let inImport = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const word = token.value;
    if (word === 'module' || word === 'macromodule') {
      if (tokens[i - 1]?.value === 'extern') continue;
      start = token;
      const next = tokens[i + 1]?.value;
      const candidate =
        tokens[i + (next === 'static' || next === 'automatic' ? 2 : 1)];
      name = isName(candidate) ? candidate : undefined;
      headerEnd = 0;
      depth = 0;
      inImport = false;
      continue;
    }
    if (!start || !name) continue;
    if (word === 'endmodule') {
      let last = token;
      if (tokens[i + 1]?.value === ':' && tokens[i + 2]?.value === name.value) {
        last = tokens[i + 2];
        i += 2;
      }
      if (headerEnd) {
        modules.push({
          start: start.line,
          end: last.line,
          name: name.value,
          signature: source.slice(start.offset, headerEnd),
          text: source.slice(start.offset, last.offset + last.value.length),
        });
      }
      start = undefined;
      continue;
    }
    if (headerEnd) continue;
    // Package imports and packed-struct type parameters have their own semicolons.
    if (word === '(' || word === '[' || word === '{') depth++;
    else if (word === ')' || word === ']' || word === '}') depth--;
    else if (depth === 0 && word === 'import') inImport = true;
    else if (depth === 0 && word === ';') {
      if (!inImport) headerEnd = token.offset + 1;
      inImport = false;
    }
  }
  return modules;
}
