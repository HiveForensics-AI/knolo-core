import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import type { SourceItem } from './braces.js';
import { scanCSharpItems } from './csharp.js';
import { CodeImageError } from './errors.js';
import { scanGoItems } from './go.js';
import { scanJavaItems } from './java.js';
import { scanRustItems } from './rust.js';

export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_CHUNKS_PER_FILE = 200;
export const MAX_DOCS = 10_000;
export const PYTHON_CHUNKER = 'python-scan-v1';
export const RUST_CHUNKER = 'rust-scan-v1';
export const GO_CHUNKER = 'go-scan-v1';
export const JAVA_CHUNKER = 'java-scan-v1';
export const CSHARP_CHUNKER = 'csharp-scan-v1';

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.rs',
  '.go',
  '.java',
  '.cs',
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

/** A source file that breaks a per-file limit, and the code of that limit. */
export type SkippedFile = { path: string; error: string };

export function typescriptChunkerId(): string {
  return `typescript-sourcefile/${ts.version}`;
}

/**
 * Read every source file below `root`. A file that is too large, is not UTF-8,
 * or has too many chunks stops the scan, unless `onSkip` is given: then that
 * file is reported and left out. A scan that would leave out every file fails.
 */
export async function scanWorkspace(
  root: string,
  onSkip?: (file: SkippedFile) => void
): Promise<CodeChunk[]> {
  const resolved = path.resolve(root);
  const realRoot = await realpath(resolved);
  const files = await collectFiles(resolved, realRoot);
  if (files.length === 0) {
    throw new CodeImageError(
      'CODE_NO_SOURCES',
      'No TypeScript, JavaScript, Python, Rust, Go, Java, or C# files were found.'
    );
  }
  let firstSkip: CodeImageError | undefined;
  const skip = (file: string, error: CodeImageError) => {
    if (!onSkip) throw error;
    firstSkip ??= error;
    onSkip({ path: file, error: error.code });
  };
  const chunks: CodeChunk[] = [];
  for (const file of files) {
    const relative = toPosix(path.relative(resolved, file));
    assertPortablePath(relative);
    const info = await stat(file);
    if (info.size > MAX_FILE_BYTES) {
      skip(relative, fileTooLarge(relative));
      continue;
    }
    const bytes = await readFile(file);
    if (bytes.byteLength > MAX_FILE_BYTES) {
      skip(relative, fileTooLarge(relative));
      continue;
    }
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      skip(
        relative,
        new CodeImageError(
          'CODE_INVALID_UTF8',
          `${relative} is not valid UTF-8.`
        )
      );
      continue;
    }
    const extracted = scanFile(relative, text);
    if (extracted.length > MAX_CHUNKS_PER_FILE) {
      skip(
        relative,
        new CodeImageError(
          'CODE_TOO_MANY_CHUNKS',
          `${relative} has more than ${MAX_CHUNKS_PER_FILE} chunks.`
        )
      );
      continue;
    }
    chunks.push(...extracted);
    chunks.push(structureChunk(relative, text, extracted));
  }
  if (chunks.length === 0 && firstSkip) throw firstSkip;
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

function fileTooLarge(relative: string): CodeImageError {
  return new CodeImageError(
    'CODE_FILE_TOO_LARGE',
    `${relative} is larger than ${MAX_FILE_BYTES} bytes.`
  );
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
      if (await isGenerated(entry.name, full)) continue;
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

/** Cargo, Go, and NuGet leave these files in what they build or copy. */
const GENERATED_MARKERS = new Map([
  ['target', 'CACHEDIR.TAG'],
  ['vendor', 'modules.txt'],
  ['obj', 'project.assets.json'],
]);

/** Any other directory with such a name holds sources. */
async function isGenerated(name: string, directory: string): Promise<boolean> {
  const marker = GENERATED_MARKERS.get(name);
  if (!marker) return false;
  try {
    return (await stat(path.join(directory, marker))).isFile();
  } catch {
    return false;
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

function scanFile(filePath: string, text: string): CodeChunk[] {
  switch (path.posix.extname(filePath)) {
    case '.py':
      return scanPython(filePath, text);
    case '.rs':
      return itemChunks(filePath, text, scanRustItems(text));
    case '.go':
      return itemChunks(filePath, text, scanGoItems(text));
    case '.java':
      return itemChunks(filePath, text, scanJavaItems(text));
    case '.cs':
      return itemChunks(filePath, text, scanCSharpItems(text));
    default:
      return scanTypeScript(filePath, text);
  }
}

function itemChunks(
  filePath: string,
  text: string,
  items: SourceItem[]
): CodeChunk[] {
  const lineStarts = [0];
  for (const match of text.matchAll(/\n/gu)) lineStarts.push(match.index + 1);
  const lineOf = (offset: number) => {
    let low = 0;
    let high = lineStarts.length;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if ((lineStarts[middle] ?? 0) <= offset) low = middle;
      else high = middle;
    }
    return low + 1;
  };
  return items.map((item) => {
    const start = lineOf(item.start);
    const end = lineOf(Math.max(item.start, item.end - 1));
    const name = sanitizeName(item.name);
    return {
      id: chunkId(filePath, start, end, item.kind, name),
      path: filePath,
      start,
      end,
      kind: item.kind,
      name,
      text: text.slice(item.start, item.end).trim(),
      signature: item.signature,
    };
  });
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
  return chunks;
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

function scanPython(filePath: string, text: string): CodeChunk[] {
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
