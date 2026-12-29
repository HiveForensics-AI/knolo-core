import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { CodeImageError } from './errors.js';
import { structureFits } from './response.js';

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

type CompactLiteral = {
  chunk: CodeChunk;
  short: string;
  row: number;
  indent: string;
};

type ScannedFile = {
  compact?: CompactLiteral[];
  chunks: CodeChunk[];
  signatures: string[];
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
    const {
      chunks: extracted,
      signatures,
      compact,
    } = path.extname(file) === '.py'
      ? scanPython(relative, text)
      : scanTypeScript(relative, text);
    if (extracted.length > MAX_CHUNKS_PER_FILE) {
      throw new CodeImageError(
        'CODE_TOO_MANY_CHUNKS',
        `${relative} has more than ${MAX_CHUNKS_PER_FILE} chunks.`
      );
    }
    const structure = structureChunk(relative, text, signatures);
    // Files are sorted by path and the structure precedes its declarations.
    if (compact?.length) {
      const { signature, ...outline } = structure;
      if (!structureFits(outline, chunks.length)) {
        // Namespace headers and braces occupy rows without a matching member.
        const rows = signatures.slice();
        for (const { row, indent, short } of compact) {
          rows[row] = indent + short;
        }
        outline.text = [signature, ...rows, ''].join('\n');
        if (structureFits(outline, chunks.length)) {
          structure.text = outline.text;
          for (const { chunk, short } of compact) chunk.signature = short;
        }
      }
    }
    chunks.push(...extracted, structure);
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
  // Use the same ordering as compareChunks, including on Windows.
  found.sort((left, right) => compareText(toPosix(left), toPosix(right)));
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

function scanTypeScript(filePath: string, text: string): ScannedFile {
  const source = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(filePath)
  );
  const chunks: CodeChunk[] = [];
  const namespaces: CodeChunk[] = [];
  const signatures: string[] = [];
  const compact: CompactLiteral[] = [];
  let depth = 0;
  const emit = (chunk: CodeChunk) => {
    chunks.push(chunk);
    signatures.push('  '.repeat(depth) + chunk.signature);
  };
  const handledClasses = new Set<ts.Node>();
  function rememberLiteral(
    chunk: CodeChunk,
    node: ts.Node,
    value: ts.Expression | undefined,
    prefix = ''
  ) {
    if (!value) return;
    if (
      !ts.isStringLiteralLike(value) &&
      !ts.isTemplateExpression(value) &&
      !ts.isArrayLiteralExpression(value) &&
      !ts.isObjectLiteralExpression(value)
    ) {
      return;
    }
    const short =
      prefix +
      text.slice(node.getStart(source), value.getStart(source)) +
      '…' +
      text.slice(value.getEnd(), node.getEnd());
    if (Buffer.byteLength(short) < Buffer.byteLength(chunk.signature)) {
      compact.push({
        chunk,
        short,
        row: signatures.length,
        indent: '  '.repeat(depth),
      });
    }
  }
  const visit = (node: ts.Node, insideClass: boolean) => {
    if (
      ts.isModuleDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      hasExport(node)
    ) {
      // A dotted namespace has one header but several nested declaration nodes.
      let body = node.body;
      while (body && ts.isModuleDeclaration(body)) body = body.body;
      if (body && ts.isModuleBlock(body)) {
        const header = trimTrailing(
          source.text.slice(node.getStart(source), body.getStart(source))
        );
        namespaces.push(
          nodeChunk(source, filePath, node, 'export', node.name.text, header)
        );
        signatures.push('  '.repeat(depth) + header + ' {');
        depth += 1;
        ts.forEachChild(body, (child) => visit(child, false));
        depth -= 1;
        signatures.push('  '.repeat(depth) + '}');
        return;
      }
    }
    if (ts.isClassDeclaration(node)) {
      const name = nodeName(node.name, 'default');
      emit(nodeChunk(source, filePath, node, 'class', name));
      ts.forEachChild(node, (child) => visit(child, true));
      return;
    }
    if (ts.isClassExpression(node)) {
      if (!handledClasses.has(node)) {
        emit(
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
      emit(nodeChunk(source, filePath, node, 'method', name));
    } else if (ts.isFunctionDeclaration(node)) {
      emit(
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
        emit(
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
        const target = prefix === undefined ? node : declaration;
        const chunk = nodeChunk(
          source,
          filePath,
          target,
          exportKind(initializer),
          name
        );
        const lead = prefix === undefined ? '' : prefix + ' ';
        chunk.signature = lead + chunk.signature;
        // Destructuring patterns can contain their own executable defaults.
        if (ts.isIdentifier(declaration.name)) {
          rememberLiteral(chunk, target, initializer, lead);
        }
        emit(chunk);
      }
    } else if (ts.isExportAssignment(node)) {
      const name = node.isExportEquals ? 'exports' : 'default';
      const expression = unwrapExpression(node.expression);
      if (expression && ts.isClassExpression(expression)) {
        handledClasses.add(expression);
      }
      const chunk = nodeChunk(
        source,
        filePath,
        node,
        exportKind(expression),
        name
      );
      rememberLiteral(chunk, node, expression);
      emit(chunk);
    } else if (ts.isExportDeclaration(node)) {
      emit(nodeChunk(source, filePath, node, 'export', 'exports'));
    }
    ts.forEachChild(node, (child) => visit(child, false));
  };
  visit(source, false);
  // Stable sorting gives existing exports their original IDs on same-line ties.
  return { chunks: chunks.concat(namespaces), signatures, compact };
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
  return ts.isArrowFunction(unwrapped) || ts.isFunctionExpression(unwrapped)
    ? 'function'
    : 'export';
}

function nodeChunk(
  source: ts.SourceFile,
  filePath: string,
  node: ts.Node,
  kind: CodeKind,
  name: string,
  signature = signatureOf(source, node)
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
    signature,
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

function scanPython(filePath: string, text: string): ScannedFile {
  const lines = text.split(/\r?\n/u);
  const chunks: CodeChunk[] = [];
  const classIndents: number[] = [];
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
  return { chunks, signatures: chunks.map((chunk) => chunk.signature) };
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
  signatures: string[]
): CodeChunk {
  const lines = text.split(/\r?\n/u);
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
