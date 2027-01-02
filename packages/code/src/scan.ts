import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { CodeImageError } from './errors.js';

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_CHUNKS_PER_FILE = 200;
export const MAX_DOCS = 10_000;
export const PYTHON_CHUNKER = 'python-scan-v1';

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
]);
const SKIP_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  '.git',
  '.knolo',
  'coverage',
  '__pycache__',
]);
const KIND_ORDER = {
  structure: 0,
  class: 1,
  method: 2,
  function: 3,
  export: 4,
} as const;

export type CodeKind = keyof typeof KIND_ORDER;

export type CodeChunk = {
  id: string;
  path: string;
  start: number;
  end: number;
  kind: CodeKind;
  name: string;
  text: string;
  signature: string;
};

export function typescriptChunkerId(): string {
  return `typescript-sourcefile/${ts.version}`;
}

export async function scanWorkspace(root: string): Promise<CodeChunk[]> {
  const resolved = path.resolve(root);
  const realRoot = await realpath(resolved);
  const files = await collectFiles(resolved, realRoot);
  if (files.length === 0) {
    throw new CodeImageError(
      'CODE_NO_SOURCES',
      'No TypeScript, JavaScript, or Python files were found.'
    );
  }
  const chunks: CodeChunk[] = [];
  for (const file of files) {
    const relative = toPosix(path.relative(resolved, file));
    assertPortablePath(relative);
    const info = await stat(file);
    if (info.size > MAX_FILE_BYTES) {
      throw new CodeImageError(
        'CODE_FILE_TOO_LARGE',
        `${relative} is larger than ${MAX_FILE_BYTES} bytes.`
      );
    }
    const bytes = await readFile(file);
    if (bytes.byteLength > MAX_FILE_BYTES) {
      throw new CodeImageError(
        'CODE_FILE_TOO_LARGE',
        `${relative} is larger than ${MAX_FILE_BYTES} bytes.`
      );
    }
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new CodeImageError(
        'CODE_INVALID_UTF8',
        `${relative} is not valid UTF-8.`
      );
    }
    const extracted =
      path.extname(file) === '.py'
        ? scanPython(relative, text)
        : scanTypeScript(relative, text);
    if (extracted.length > MAX_CHUNKS_PER_FILE) {
      throw new CodeImageError(
        'CODE_TOO_MANY_CHUNKS',
        `${relative} has more than ${MAX_CHUNKS_PER_FILE} chunks.`
      );
    }
    chunks.push(...extracted);
    chunks.push(structureChunk(relative, text, extracted));
  }
  chunks.sort(compareChunks);
  assignUniqueIds(chunks);
  if (chunks.length > MAX_DOCS) {
    throw new CodeImageError(
      'CODE_TOO_MANY_CHUNKS',
      `The workspace has more than ${MAX_DOCS} chunks.`
    );
  }
  return chunks;
}

async function collectFiles(root: string, realRoot: string): Promise<string[]> {
  const found: string[] = [];
  await walk(root, realRoot, root, found);
  found.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
  return found;
}

async function walk(
  root: string,
  realRoot: string,
  directory: string,
  found: string[]
): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) =>
    left.name < right.name ? -1 : left.name > right.name ? 1 : 0
  );
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      let target: string;
      try {
        target = await realpath(full);
      } catch {
        throw new CodeImageError(
          'CODE_PATH_ESCAPE',
          `${toPosix(path.relative(root, full))} is a broken symlink.`
        );
      }
      const relative = path.relative(realRoot, target);
      if (escapesRoot(relative)) {
        throw new CodeImageError(
          'CODE_PATH_ESCAPE',
          `${toPosix(path.relative(root, full))} points outside the root.`
        );
      }
      continue;
    }
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) {
        continue;
      }
      await walk(root, realRoot, full, found);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!isSourceFile(entry.name)) continue;
    const relative = path.relative(root, full);
    if (escapesRoot(relative)) {
      throw new CodeImageError(
        'CODE_PATH_ESCAPE',
        `${entry.name} points outside the root.`
      );
    }
    found.push(full);
  }
}

function escapesRoot(relative: string): boolean {
  return (
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
}

function isSourceFile(name: string): boolean {
  if (name.endsWith('.d.ts') || name.endsWith('.min.js')) return false;
  return SOURCE_EXTENSIONS.has(path.extname(name));
}

function scanTypeScript(filePath: string, text: string): CodeChunk[] {
  const source = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(filePath)
  );
  const chunks: CodeChunk[] = [];
  const handledClasses = new Set<ts.Node>();
  const visit = (node: ts.Node, insideClass: boolean) => {
    if (ts.isClassDeclaration(node)) {
      const name = nodeName(node.name, 'default');
      chunks.push(nodeChunk(source, filePath, node, 'class', name));
      ts.forEachChild(node, (child) => visit(child, true));
      return;
    }
    if (ts.isClassExpression(node)) {
      if (!handledClasses.has(node)) {
        chunks.push(
          nodeChunk(source, filePath, node, 'class', classExpressionName(node))
        );
      }
      ts.forEachChild(node, (child) => visit(child, true));
      return;
    }
    if (
      insideClass &&
      (ts.isMethodDeclaration(node) ||
        ts.isConstructorDeclaration(node) ||
        ts.isGetAccessor(node) ||
        ts.isSetAccessor(node))
    ) {
      const name = ts.isConstructorDeclaration(node)
        ? 'constructor'
        : nodeName(node.name, 'anon');
      chunks.push(nodeChunk(source, filePath, node, 'method', name));
    } else if (ts.isFunctionDeclaration(node)) {
      chunks.push(
        nodeChunk(
          source,
          filePath,
          node,
          'function',
          nodeName(node.name, 'default')
        )
      );
    } else if (
      ts.isInterfaceDeclaration(node) ||
      ts.isTypeAliasDeclaration(node) ||
      ts.isEnumDeclaration(node)
    ) {
      if (hasExport(node)) {
        chunks.push(
          nodeChunk(
            source,
            filePath,
            node,
            'export',
            nodeName(node.name, 'default')
          )
        );
      }
    } else if (ts.isVariableStatement(node) && hasExport(node)) {
      const { declarations } = node.declarationList;
      // A sibling initializer can exceed the response limit on its own.
      // Cite each declaration separately and keep the prefix in its signature.
      const prefix =
        declarations.length > 1
          ? source.text.slice(node.getStart(source), declarations.pos)
          : undefined;
      for (const declaration of declarations) {
        const name = nodeName(declaration.name, 'default');
        const initializer = unwrapExpression(declaration.initializer);
        if (initializer && ts.isClassExpression(initializer)) {
          handledClasses.add(initializer);
        }
        const chunk = nodeChunk(
          source,
          filePath,
          prefix === undefined ? node : declaration,
          exportKind(initializer),
          name
        );
        if (prefix !== undefined) {
          chunk.signature = `${prefix} ${chunk.signature}`;
        }
        chunks.push(chunk);
      }
    } else if (ts.isExportAssignment(node)) {
      const name = node.isExportEquals ? 'exports' : 'default';
      const expression = unwrapExpression(node.expression);
      if (expression && ts.isClassExpression(expression)) {
        handledClasses.add(expression);
      }
      chunks.push(
        nodeChunk(source, filePath, node, exportKind(expression), name)
      );
    } else if (ts.isExportDeclaration(node)) {
      chunks.push(nodeChunk(source, filePath, node, 'export', 'exports'));
    }
    ts.forEachChild(node, (child) => visit(child, false));
  };
  visit(source, false);
  return withAssignedFunctions(source, filePath, chunks);
}

/**
 * `const load = () => {}` and `app.use = function () {}` are functions like
 * `function load() {}`. Add the ones at the top level that have no chunk yet.
 */
function withAssignedFunctions(
  source: ts.SourceFile,
  filePath: string,
  chunks: CodeChunk[]
): CodeChunk[] {
  const ids = new Set(chunks.map((chunk) => chunk.id));
  const added: CodeChunk[] = [];
  const add = (node: ts.Node, name: string, keyword = '') => {
    const chunk = nodeChunk(source, filePath, node, 'function', name);
    chunk.signature = `${keyword}${chunk.signature}`;
    if (!ids.has(chunk.id)) added.push(chunk);
  };
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement) && !hasExport(statement)) {
      const { declarations } = statement.declarationList;
      const start = statement.getStart(source);
      const keyword = source.text.slice(start, declarations.pos).trim();
      for (const declaration of declarations) {
        const { name, initializer } = declaration;
        if (!ts.isIdentifier(name) || !holdsFunction(initializer)) continue;
        if (declarations.length === 1) add(statement, name.text);
        else add(declaration, name.text, `${keyword} `);
      }
    } else if (ts.isExpressionStatement(statement)) {
      const { expression } = statement;
      if (!isAssignment(expression)) continue;
      let value = expression.right;
      while (isAssignment(value)) value = value.right;
      if (isFunctionValue(unwrapExpression(value))) {
        add(statement, assignedName(expression.left));
      }
    }
  }
  // One file over the limit refuses the whole build. A generated file with
  // hundreds of assigned functions keeps only its other chunks instead.
  if (chunks.length + added.length > MAX_CHUNKS_PER_FILE) return chunks;
  // Keep the order of the file in the structure chunk.
  return [...chunks, ...added].sort((left, right) => left.start - right.start);
}

function isAssignment(node: ts.Expression): node is ts.BinaryExpression {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken
  );
}

function assignedName(target: ts.Expression): string {
  if (ts.isPropertyAccessExpression(target)) {
    return nodeName(target.name, 'anon');
  }
  if (ts.isElementAccessExpression(target)) {
    return nodeName(target.argumentExpression, 'anon');
  }
  return nodeName(target, 'anon');
}

function isFunctionValue(value: ts.Expression | undefined): boolean {
  return (
    value !== undefined &&
    (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
  );
}

/** A function, or a wrapper such as `memo(() => {})` and `React.memo(...)`. */
function holdsFunction(initializer: ts.Expression | undefined): boolean {
  const value = unwrapExpression(initializer);
  if (!value || !ts.isCallExpression(value)) return isFunctionValue(value);
  const callee = value.expression;
  // `items.map((item) => ...)` returns data and not a function.
  const wraps =
    ts.isIdentifier(callee) ||
    (ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'React');
  return wraps && value.arguments.some(holdsFunction);
}

function isExpressionWrapper(
  node: ts.Node
): node is
  | ts.ParenthesizedExpression
  | ts.AsExpression
  | ts.SatisfiesExpression
  | ts.TypeAssertion
  | ts.NonNullExpression {
  return (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isNonNullExpression(node)
  );
}

function unwrapExpression(
  value: ts.Expression | undefined
): ts.Expression | undefined {
  let current = value;
  while (current && isExpressionWrapper(current)) current = current.expression;
  return current;
}

function classExpressionName(node: ts.ClassExpression): string {
  if (node.name) return nodeName(node.name, 'anon');
  let current: ts.Node = node;
  let parent: ts.Node | undefined = node.parent;
  while (
    parent &&
    isExpressionWrapper(parent) &&
    parent.expression === current
  ) {
    current = parent;
    parent = parent.parent;
  }
  if (
    parent &&
    (ts.isVariableDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertyAssignment(parent)) &&
    parent.initializer === current
  ) {
    return nodeName(parent.name, 'anon');
  }
  return 'anon';
}

function exportKind(value: ts.Expression | undefined): CodeKind {
  const unwrapped = unwrapExpression(value);
  if (!unwrapped) return 'export';
  if (ts.isClassExpression(unwrapped)) return 'class';
  return isFunctionValue(unwrapped) ? 'function' : 'export';
}

function nodeChunk(
  source: ts.SourceFile,
  filePath: string,
  node: ts.Node,
  kind: CodeKind,
  name: string
): CodeChunk {
  const range = lineRange(source, node);
  const safeName = sanitizeName(name);
  return {
    id: chunkId(filePath, range.start, range.end, kind, safeName),
    path: filePath,
    start: range.start,
    end: range.end,
    kind,
    name: safeName,
    text: node.getText(source).trim(),
    signature: signatureOf(source, node),
  };
}

function signatureOf(source: ts.SourceFile, node: ts.Node): string {
  const ranges = bodyRanges(source, node);
  const start = node.getStart(source);
  const end = node.getEnd();
  if (ranges.length === 0) return trimTrailing(source.text.slice(start, end));
  let cursor = start;
  let text = '';
  for (const range of ranges) {
    if (range.start < cursor || range.end > end) continue;
    text += source.text.slice(cursor, range.start);
    cursor = range.end;
  }
  text += source.text.slice(cursor, end);
  return trimTrailing(text);
}

function bodyRanges(
  source: ts.SourceFile,
  node: ts.Node
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const visit = (current: ts.Node) => {
    if (isFunctionLike(current) && current.body) {
      ranges.push({
        start: current.body.getStart(source),
        end: current.body.getEnd(),
      });
      return;
    }
    if (ts.isClassStaticBlockDeclaration(current)) {
      ranges.push({
        start: current.body.getStart(source),
        end: current.body.getEnd(),
      });
      return;
    }
    ts.forEachChild(current, visit);
  };
  visit(node);
  ranges.sort((left, right) => left.start - right.start);
  return ranges;
}

function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessor(node) ||
    ts.isSetAccessor(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node)
  );
}

// A line at column zero may still be a docstring example or an argument
// inside a call. Return whether the statement continues on the next line.
function trackPythonLine(
  line: string,
  state: { quote: string; depth: number; multiple?: boolean }
): boolean {
  let { quote } = state;
  let continued = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        if (i + 1 === line.length) {
          state.quote = quote;
          return true;
        }
        i += 1;
      } else if (line.startsWith(quote, i)) {
        i += quote.length - 1;
        quote = '';
      }
    } else if (ch === '#') {
      break;
    } else if (ch === ';' && state.depth === 0) {
      state.multiple = true;
    } else if (ch === '\\' && i + 1 === line.length) {
      continued = true;
    } else if (ch === '"' || ch === "'") {
      quote = line.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch;
      i += quote.length - 1;
    } else if (ch === '(' || ch === '[' || ch === '{') {
      state.depth += 1;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      state.depth = Math.max(0, state.depth - 1);
    }
  }
  state.quote = quote.length === 3 ? quote : '';
  return continued || state.depth > 0 || state.quote !== '';
}

// Accept single-line types such as Final[tuple[str, ...]]. Do not read an
// equals sign inside a comment, a call or an unfinished type as an assignment.
function isExportAnnotation(text: string): boolean {
  if (!/^:[ \t]*[A-Za-z_][\w. \t|,\[\]]*$/u.test(text)) return false;
  let depth = 0;
  for (const ch of text) {
    if (ch === '[') depth += 1;
    if (ch === ']') depth -= 1;
    if (depth < 0 || (depth === 0 && ch === ',')) return false;
  }
  return depth === 0;
}

// Only accept literal module-level lists and tuples of quoted identifiers.
// Keep the source for expansion, but omit comments from the outline.
function pythonExports(
  filePath: string,
  lines: string[],
  index: number
): CodeChunk | undefined {
  const match = /^__all__([^=]*)=[ \t]*(\[|\(|(?=['"]))/u.exec(
    lines[index] ?? ''
  );
  if (!match) return;
  const annotation = match[1].trim();
  if (annotation && !isExportAnnotation(annotation)) return;
  // For an unparenthesized tuple the match stops before the first quote.
  const open = match[2];
  const close = open === '[' ? ']' : open === '(' ? ')' : '';
  const parts: string[] = [];
  for (let i = index; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').slice(i === index ? match[0].length : 0);
    const part = line.split('#', 1)[0]?.trim() ?? '';
    const done = !open || part.endsWith(close);
    const value = open && done ? part.slice(0, -1) : part;
    if (/[^ \t\w,'"]/u.test(value)) return;
    parts.push(value);
    if (!done) continue;
    const items = parts.join(' ').trim();
    const names = items ? items.split(',').map((name) => name.trim()) : [];
    // The comma makes a single name a tuple, with or without parentheses.
    if (open !== '[' && items && !items.includes(',')) return;
    if (names.at(-1) === '') names.pop();
    const literal = /^(['"])[A-Za-z_]\w*\1$/u;
    if (!names.every((name) => literal.test(name))) return;
    const comma = open !== '[' && names.length === 1 ? ',' : '';
    return {
      id: chunkId(filePath, index + 1, i + 1, 'export', 'exports'),
      path: filePath,
      start: index + 1,
      end: i + 1,
      kind: 'export',
      name: 'exports',
      text: lines
        .slice(index, i + 1)
        .join('\n')
        .trim(),
      signature: `__all__ = ${open}${names.join(', ')}${comma}${close}`,
    };
  }
}

// Only explicit aliases have a recognizable header without resolving names.
function pythonTypeAlias(
  filePath: string,
  lines: string[],
  index: number
): CodeChunk | undefined {
  const line = lines[index];
  const match =
    /^type[ \t]+([A-Za-z_]\w*)(?:[ \t]*\[[^#]*?\])?[ \t]*=(?!=)/u.exec(line) ??
    /^([A-Za-z_]\w*)[ \t]*:[ \t]*(?:(?:typing|typing_extensions)\.)?TypeAlias[ \t]*=(?!=)/u.exec(
      line
    );
  if (!match || /^[ \t]*(?:#|$)/u.test(line.slice(match[0].length))) return;

  const state = { quote: '', depth: 0, multiple: false };
  for (let i = index; i < lines.length; i += 1) {
    if (trackPythonLine(lines[i], state)) continue;
    // A line range cannot cite just one of two statements on the same line.
    if (state.multiple) return;
    // The match already restricts the name to the heading alphabet.
    const name = match[1].slice(0, 64);
    return {
      id: chunkId(filePath, index + 1, i + 1, 'export', name),
      path: filePath,
      start: index + 1,
      end: i + 1,
      kind: 'export',
      name,
      text: lines
        .slice(index, i + 1)
        .join('\n')
        .trim(),
      signature: match[0].slice(0, -1).trimEnd(),
    };
  }
}

function scanPython(filePath: string, text: string): CodeChunk[] {
  const lines = text.split(/\r?\n/u);
  const chunks: CodeChunk[] = [];
  const classIndents: number[] = [];
  const hasAliases = text.includes('TypeAlias') || /^type[ \t]/mu.test(text);
  const hasExports = text.includes('__all__') || hasAliases;
  const state = { quote: '', depth: 0 };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (line.trim() === '') {
      index += 1;
      continue;
    }
    const indent = leadingSpaces(line);
    while (
      classIndents.length > 0 &&
      indent <= (classIndents[classIndents.length - 1] ?? -1)
    ) {
      classIndents.pop();
    }
    if (hasExports) {
      if (!state.quote && state.depth === 0 && indent === 0) {
        const exports =
          pythonExports(filePath, lines, index) ??
          (hasAliases ? pythonTypeAlias(filePath, lines, index) : undefined);
        if (exports) {
          chunks.push(exports);
          index = exports.end;
          continue;
        }
      }
      trackPythonLine(line, state);
    }
    const matched = /^([ \t]*)(?:async\s+)?def\s+([A-Za-z_]\w*)\b/u.exec(line);
    const classMatched = /^([ \t]*)class\s+([A-Za-z_]\w*)\b/u.exec(line);
    const found = classMatched ?? matched;
    if (!found) {
      index += 1;
      continue;
    }
    let start = index;
    while (start > 0) {
      const previous = lines[start - 1] ?? '';
      if (
        leadingSpaces(previous) === indent &&
        previous.trim().startsWith('@')
      ) {
        start -= 1;
        continue;
      }
      break;
    }
    const end = pythonBlockEnd(lines, index, indent);
    const name = sanitizeName(found[2] ?? 'anon');
    const kind: CodeKind = classMatched
      ? 'class'
      : classIndents.length > 0
        ? 'method'
        : 'function';
    const body = lines.slice(start, end).join('\n').trim();
    const signature = lines
      .slice(start, index + 1)
      .map((entry) => entry.trim())
      .join('\n');
    chunks.push({
      id: chunkId(filePath, start + 1, end, kind, name),
      path: filePath,
      start: start + 1,
      end,
      kind,
      name,
      text: body,
      signature,
    });
    if (classMatched) classIndents.push(indent);
    index += 1;
  }
  return chunks;
}

function pythonBlockEnd(
  lines: string[],
  header: number,
  indent: number
): number {
  let cursor = header + 1;
  let last = header + 1;
  while (cursor < lines.length) {
    const line = lines[cursor] ?? '';
    if (line.trim() === '') {
      cursor += 1;
      continue;
    }
    if (leadingSpaces(line) <= indent) break;
    cursor += 1;
    last = cursor;
  }
  return last;
}

function structureChunk(
  filePath: string,
  text: string,
  chunks: CodeChunk[]
): CodeChunk {
  const lines = text.split(/\r?\n/u);
  const signatures = chunks.map((chunk) => chunk.signature);
  const body = [`file ${filePath}`, ...signatures].join('\n');
  return {
    id: `structure/${filePath}`,
    path: filePath,
    start: 1,
    end: Math.max(1, lines.length),
    kind: 'structure',
    name: sanitizeName(path.posix.basename(filePath).replace(/\.[^.]+$/u, '')),
    text: `${body}\n`,
    signature: `file ${filePath}`,
  };
}

function compareChunks(left: CodeChunk, right: CodeChunk): number {
  return (
    compareText(left.path, right.path) ||
    KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
    left.start - right.start ||
    compareText(left.name, right.name) ||
    compareText(left.id, right.id)
  );
}

function assignUniqueIds(chunks: CodeChunk[]): void {
  const seen = new Map<string, number>();
  for (const chunk of chunks) {
    const count = seen.get(chunk.id) ?? 0;
    seen.set(chunk.id, count + 1);
    if (count === 0) continue;
    const suffix = `-${count + 1}`;
    const base = chunk.id.slice(0, Math.max(1, 200 - suffix.length));
    chunk.id = `${base}${suffix}`;
  }
}

function chunkId(
  filePath: string,
  start: number,
  end: number,
  kind: CodeKind,
  name: string
): string {
  return `chunk/${filePath}#L${start}-L${end}/${kind}/${name}`;
}

function lineRange(
  source: ts.SourceFile,
  node: ts.Node
): { start: number; end: number } {
  const start =
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const endPosition = Math.max(node.getStart(source), node.getEnd() - 1);
  const end = source.getLineAndCharacterOfPosition(endPosition).line + 1;
  return { start, end: Math.max(start, end) };
}

function nodeName(name: ts.Node | undefined, fallback: string): string {
  if (!name) return fallback;
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) {
    return name.text.replace(/^#/u, '');
  }
  if (ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return fallback;
}

function hasExport(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  return (ts.getModifiers(node) ?? []).some(
    (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
  );
}

function scriptKind(filePath: string): ts.ScriptKind {
  if (filePath.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (filePath.endsWith('.ts')) return ts.ScriptKind.TS;
  if (filePath.endsWith('.jsx')) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function sanitizeName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9_$]/gu, '_').replace(/^_+/u, '');
  const token = cleaned.slice(0, 64);
  if (!token) return 'anon';
  if (!/^[A-Za-z_$]/u.test(token)) return `n_${token}`.slice(0, 64);
  return token;
}

function assertPortablePath(filePath: string): void {
  if (filePath.includes('#') || /[[\]\n\r\0]/u.test(filePath)) {
    throw new CodeImageError(
      'CODE_PATH_ESCAPE',
      `${filePath} contains a character the chunk id cannot store.`
    );
  }
}

function leadingSpaces(line: string): number {
  // Python expands a tab to the next multiple of 8 columns.
  let width = 0;
  for (const char of /^[ \t]*/u.exec(line)?.[0] ?? '') {
    width = char === '\t' ? width + 8 - (width % 8) : width + 1;
  }
  return width;
}

function trimTrailing(text: string): string {
  return text.replace(/\s+$/u, '');
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function toPosix(filePath: string): string {
  return filePath.split(path.sep).join('/');
}
