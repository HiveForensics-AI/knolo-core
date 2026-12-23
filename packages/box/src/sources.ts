import { createHash, type Hash } from 'node:crypto';
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  matchKnowledgePublishSecretsV5,
  openKnowledgeImageV5,
} from '@knolo/core';
import { citationHeader, sliceText } from './chunk.js';
import type { BoxConfig, BoxScopeName } from './config.js';
import { isDeniedPath, isInsideRoot } from './deny.js';
import {
  CHAT_FILE_BYTE_CAP,
  chatFileTooLarge,
  FILE_BYTE_CAP,
  SESSION_BYTE_CAP,
  SESSION_COUNT_CAP,
  turnTooLarge,
} from './limits.js';
import { BoxError } from './errors.js';

export type IndexedChunk = {
  scope: BoxScopeName;
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  text: string;
};

export type SkippedPath = {
  path: string;
  reason: 'missing-root' | 'too-large' | 'unreadable-image';
};

export type ScopeCorpus = {
  scope: BoxScopeName;
  chunks: IndexedChunk[];
  sourceDigest: string;
  skipped: SkippedPath[];
};

const FILE_EXTENSIONS = new Set(['.md', '.mdx', '.txt', '.markdown']);
const PRIVATE_BUNDLED_SCOPES = new Set(['memory', 'transcripts']);
const VALID_SCOPES = new Set<BoxScopeName>([
  'files',
  'skills',
  'memory',
  'transcripts',
]);
const MAX_JSON_TEXT_DEPTH = 64;
const READ_CHUNK_BYTES = 65_536;
const encoder = new TextEncoder();

class FileTooLargeError extends Error {
  constructor() {
    super('Source file exceeded byte cap.');
  }
}

// Array.isArray throws on a revoked Proxy; report it as an unusable value.
function isArray(value: unknown): value is any[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isRevokedProxy(value: unknown): boolean {
  try {
    Array.isArray(value);
    return false;
  } catch {
    return true;
  }
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

async function readBoundedBytes(
  filePath: string,
  maxBytes: number
): Promise<Buffer> {
  const handle = await open(filePath, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      const error = new Error(
        'Source path is not a regular file.'
      ) as NodeJS.ErrnoException;
      error.code = 'ENOTDIR';
      throw error;
    }
    if (info.size > maxBytes) throw new FileTooLargeError();
    const chunks: Buffer[] = [];
    let total = 0;
    for (;;) {
      const want = Math.min(READ_CHUNK_BYTES, maxBytes - total + 1);
      const chunk = Buffer.allocUnsafe(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) throw new FileTooLargeError();
      chunks.push(bytesRead === want ? chunk : chunk.subarray(0, bytesRead));
    }
    return Buffer.concat(chunks, total);
  } finally {
    await handle.close();
  }
}

export async function digestScopeSources(input: {
  scope: BoxScopeName;
  roots: readonly string[];
  grokHome: string;
}): Promise<{
  sourceDigest: string | null;
  missingRoot: boolean;
  blocked?: boolean;
}> {
  if (
    !input ||
    typeof input !== 'object' ||
    isRevokedProxy(input) ||
    isArray(input)
  ) {
    throw new TypeError('digestScopeSources input must be an object.');
  }
  const scope = hasOwn(input, 'scope') ? input.scope : undefined;
  if (typeof scope !== 'string' || !VALID_SCOPES.has(scope as BoxScopeName)) {
    throw new RangeError('digestScopeSources scope must be a valid box scope.');
  }
  const rawRoots = hasOwn(input, 'roots') ? input.roots : undefined;
  if (!isArray(rawRoots)) {
    throw new TypeError(
      'digestScopeSources roots must be an array of strings.'
    );
  }
  const roots: string[] = [];
  for (let index = 0; index < rawRoots.length; index += 1) {
    if (!hasOwn(rawRoots, index) || typeof rawRoots[index] !== 'string') {
      throw new TypeError(
        'digestScopeSources roots must be a dense string array.'
      );
    }
    roots.push(rawRoots[index]);
  }
  const grokHome = hasOwn(input, 'grokHome') ? input.grokHome : undefined;
  if (typeof grokHome !== 'string') {
    throw new TypeError('digestScopeSources grokHome must be a string.');
  }
  const scopes: BoxConfig['scopes'] = {
    files: { roots: [] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  };
  scopes[scope as BoxScopeName] = { roots };
  const config: BoxConfig = {
    output: grokHome,
    grokHome,
    agents: ['box'],
    scopes,
  };
  try {
    const corpora = await collectCorpora(config);
    const corpus = corpora.find((item) => item.scope === scope);
    if (!corpus) return { sourceDigest: null, missingRoot: true };
    return {
      sourceDigest: corpus.sourceDigest,
      missingRoot: scopeMissingRoot(roots, corpus),
    };
  } catch (error) {
    if (error instanceof BoxError && error.code === 'BOX_SECRET') {
      return { sourceDigest: null, missingRoot: false, blocked: true };
    }
    if (isUnreadableSource(error)) {
      return { sourceDigest: null, missingRoot: true };
    }
    throw error;
  }
}

export function scopeMissingRoot(
  roots: readonly string[],
  corpus: ScopeCorpus
): boolean {
  return (
    roots.length === 0 ||
    roots.some((root) =>
      corpus.skipped.some(
        (item) => item.reason === 'missing-root' && item.path === root
      )
    )
  );
}

// True when no configured root exists. An empty scope with at least one
// readable root records its fingerprint, so text added to that root later is
// seen even while a sibling root is still missing.
export function scopeRootsAllMissing(
  roots: readonly string[],
  corpus: ScopeCorpus
): boolean {
  return roots.every((root) =>
    corpus.skipped.some(
      (item) => item.reason === 'missing-root' && item.path === root
    )
  );
}

export function isUnreadableSource(error: unknown): boolean {
  if (error instanceof BoxError && error.code === 'BOX_SECRET') return true;
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return (
    code === 'ENOENT' ||
    code === 'EACCES' ||
    code === 'EPERM' ||
    code === 'ENOTDIR'
  );
}

export async function collectCorpora(
  config: BoxConfig
): Promise<ScopeCorpus[]> {
  // Scope roots are walked through realpath, so file paths are always
  // resolved. Resolve grokHome the same way, or a grokHome reached through a
  // symlink (macOS /var -> /private/var, a symlinked home) never contains
  // those paths and every source label falls back to the scope-root form.
  const resolved: BoxConfig = {
    ...config,
    grokHome: await realpathOrSelf(config.grokHome),
  };
  const corpora: ScopeCorpus[] = [];
  for (const scope of ['skills', 'files', 'memory', 'transcripts'] as const) {
    const corpus =
      scope === 'transcripts'
        ? await collectTranscripts(resolved)
        : await collectFiles(resolved, scope);
    assertNoSecrets(corpus.chunks);
    corpora.push(corpus);
  }
  return corpora;
}

export function selectNewestSessions<
  T extends { updatedAt: string; path: string },
>(sessions: readonly T[], limit = SESSION_COUNT_CAP): T[] {
  if (!isArray(sessions)) {
    throw new TypeError('sessions must be an array.');
  }
  if (
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    limit < 0 ||
    Object.is(limit, -0)
  ) {
    throw new RangeError(
      'session selection limit must be a non-negative safe integer.'
    );
  }
  const snapped: Array<{
    session: T;
    time: number | null;
    timeKey: Buffer;
    pathKey: Buffer;
  }> = [];
  for (let index = 0; index < sessions.length; index += 1) {
    if (!hasOwn(sessions, index)) {
      throw new TypeError('sessions array must not be sparse.');
    }
    const session = sessions[index];
    if (
      !session ||
      typeof session !== 'object' ||
      isRevokedProxy(session) ||
      isArray(session)
    ) {
      throw new TypeError('Each session entry must be an object.');
    }
    const updatedAt = hasOwn(session, 'updatedAt')
      ? session.updatedAt
      : undefined;
    const sessionPath = hasOwn(session, 'path') ? session.path : undefined;
    if (typeof updatedAt !== 'string' || typeof sessionPath !== 'string') {
      throw new TypeError(
        'Each session entry requires string updatedAt and path.'
      );
    }
    snapped.push({
      session,
      ...sessionTimestamp(updatedAt),
      pathKey: Buffer.from(sessionPath),
    });
  }
  // A tie at the cap decides which sessions enter the image. Compare UTF-8
  // bytes so changing the host locale cannot change that selection.
  return snapped
    .sort((left, right) => {
      if (left.time !== right.time) {
        if (left.time === null) return 1;
        if (right.time === null) return -1;
        return right.time - left.time;
      }
      return (
        Buffer.compare(right.timeKey, left.timeKey) ||
        Buffer.compare(left.pathKey, right.pathKey)
      );
    })
    .slice(0, limit)
    .map(({ session }) => session);
}

function sessionTimestamp(value: string) {
  // Require a zone: a local datetime must not depend on the builder's TZ.
  const match =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d+))?(?:Z|[+-]\d{2}:\d{2})$/iu.exec(
      value
    );
  const time = match ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time))
    return { time: null, timeKey: Buffer.from(value) };
  // Date.parse truncates at milliseconds, and .1234 and .123400 are equal.
  const fraction = match?.[1]?.slice(3) ?? '';
  let end = fraction.length;
  while (fraction[end - 1] === '0') end -= 1;
  return { time, timeKey: Buffer.from(fraction.slice(0, end)) };
}

async function collectFiles(
  config: BoxConfig,
  scope: 'files' | 'skills' | 'memory'
): Promise<ScopeCorpus> {
  const skipped: SkippedPath[] = [];
  const files: Array<{
    abs: string;
    source: string;
    root: string;
    key: Buffer;
  }> = [];
  const seenFiles = new Set<string>();
  const seenImages = new Set<string>();
  for (const root of config.scopes[scope].roots) {
    let realRoot: string;
    try {
      const info = await lstat(root);
      if (!info.isDirectory()) {
        skipped.push({ path: root, reason: 'missing-root' });
        continue;
      }
      realRoot = await realpath(root);
    } catch {
      skipped.push({ path: root, reason: 'missing-root' });
      continue;
    }
    await walk(realRoot, async (abs) => {
      if (!wantedFile(scope, realRoot, abs)) return;
      if (seenFiles.has(abs)) return;
      seenFiles.add(abs);
      const info = await stat(abs);
      if (info.size > FILE_BYTE_CAP) {
        skipped.push({
          path: displayPath(abs, config, realRoot),
          reason: 'too-large',
        });
        return;
      }
      const source = displayPath(abs, config, realRoot);
      files.push({ abs, source, root: realRoot, key: Buffer.from(source) });
    });
  }
  // The digest depends on order. Sort by the exact bytes fed into the hash.
  files.sort((left, right) => Buffer.compare(left.key, right.key));
  const chunks: IndexedChunk[] = [];
  const digest = createHash('sha256');
  for (const file of files) {
    let text: string;
    try {
      text = (await readBoundedBytes(file.abs, FILE_BYTE_CAP)).toString('utf8');
    } catch (error) {
      if (error instanceof FileTooLargeError) {
        skipped.push({ path: file.source, reason: 'too-large' });
        continue;
      }
      throw error;
    }
    digest.update(file.key);
    digest.update('\0');
    digest.update(text);
    digest.update('\0');
    const markdown = file.abs.endsWith('.txt') === false;
    for (const slice of sliceText(text, markdown)) {
      chunks.push({
        scope,
        source: file.source,
        locator: `lines ${slice.startLine}-${slice.endLine}`,
        text: citationHeader({
          source: file.source,
          locator: `lines ${slice.startLine}-${slice.endLine}`,
          body: slice.text,
        }),
      });
    }
    if (scope === 'skills') {
      chunks.push(
        ...(await bundledSkillChunks(
          file.abs,
          file.root,
          config,
          digest,
          skipped,
          seenImages
        ))
      );
    }
  }
  return {
    scope,
    chunks,
    sourceDigest: digest.digest('hex'),
    skipped,
  };
}

async function bundledSkillChunks(
  skillFile: string,
  scopeRoot: string,
  config: BoxConfig,
  digest: Hash,
  skipped: SkippedPath[],
  seenImages: Set<string>
): Promise<IndexedChunk[]> {
  const dir = path.dirname(skillFile);
  const imageFile = await resolveAllowedSidecar(
    path.join(dir, 'knowledge.v5'),
    scopeRoot
  );
  const policyFile = await resolveAllowedSidecar(
    path.join(dir, 'policy.json'),
    scopeRoot
  );
  if (!imageFile || !policyFile) return [];
  if (seenImages.has(imageFile.realPath)) return [];
  seenImages.add(imageFile.realPath);
  const imageSource = displayPath(imageFile.realPath, config, scopeRoot);
  if (imageFile.size > FILE_BYTE_CAP) {
    skipped.push({ path: imageSource, reason: 'too-large' });
    return [];
  }
  let bytes: Buffer;
  try {
    bytes = await readBoundedBytes(imageFile.realPath, FILE_BYTE_CAP);
  } catch (error) {
    if (error instanceof FileTooLargeError) {
      skipped.push({ path: imageSource, reason: 'too-large' });
    }
    return [];
  }
  digest.update(imageSource);
  digest.update('\0');
  digest.update(bytes);
  digest.update('\0');
  let objects: Array<{
    kind: string;
    bytes: Uint8Array;
    meta?: Record<string, unknown>;
  }>;
  try {
    objects = openKnowledgeImageV5(bytes).materialize().objects;
  } catch {
    skipped.push({ path: imageSource, reason: 'unreadable-image' });
    return [];
  }
  for (const object of objects) {
    if (object.kind !== 'chunk') continue;
    const rawScope =
      object.meta &&
      typeof object.meta === 'object' &&
      hasOwn(object.meta, 'scope')
        ? object.meta.scope
        : undefined;
    const objectScope = typeof rawScope === 'string' ? rawScope : '';
    if (PRIVATE_BUNDLED_SCOPES.has(objectScope)) {
      throw new BoxError(
        'BOX_SECRET',
        `Bundled skill image ${imageSource} contains private scope ${objectScope} and cannot be indexed into skills. No new image was written.`
      );
    }
  }
  const chunks: IndexedChunk[] = [];
  for (const object of objects) {
    if (object.kind !== 'chunk') continue;
    const text = Buffer.from(object.bytes).toString('utf8');
    for (const slice of sliceText(text, true)) {
      const locator = `lines ${slice.startLine}-${slice.endLine}`;
      chunks.push({
        scope: 'skills',
        source: imageSource,
        locator,
        text: citationHeader({
          source: imageSource,
          locator,
          body: slice.text,
        }),
      });
    }
  }
  return chunks;
}

async function collectTranscripts(config: BoxConfig): Promise<ScopeCorpus> {
  const skipped: SkippedPath[] = [];
  const found: Array<{
    dir: string;
    root: string;
    updatedAt: string;
  }> = [];
  const seenSessions = new Set<string>();
  for (const root of config.scopes.transcripts.roots) {
    let realRoot: string;
    try {
      const info = await lstat(root);
      if (!info.isDirectory()) {
        skipped.push({ path: root, reason: 'missing-root' });
        continue;
      }
      realRoot = await realpath(root);
    } catch {
      skipped.push({ path: root, reason: 'missing-root' });
      continue;
    }
    await walk(realRoot, async (abs) => {
      if (path.basename(abs) !== 'summary.json') return;
      const dir = path.dirname(abs);
      if (seenSessions.has(dir)) return;
      seenSessions.add(dir);
      const summary = await readSummary(abs);
      found.push({
        dir,
        root: realRoot,
        updatedAt: summary.updated_at ?? summary.created_at ?? '',
      });
    });
  }
  const selected = selectNewestSessions(
    found.map((item) => ({
      ...item,
      path: item.dir,
      updatedAt: item.updatedAt,
    }))
  );
  const chunks: IndexedChunk[] = [];
  const digest = createHash('sha256');
  const seenChats = new Set<string>();
  for (const session of selected) {
    const summaryPath = path.join(session.dir, 'summary.json');
    const summary = await readSummary(summaryPath);
    const source = displayPath(summaryPath, config, session.root);
    const when = summary.updated_at ?? summary.created_at;
    const agent = summary.agent_name;
    const summaryBody = summaryText(summary);
    digest.update(source);
    digest.update('\0');
    digest.update(summaryBody);
    digest.update('\0');
    if (summaryBody) {
      const lines = summaryBody.split('\n').length;
      chunks.push(
        chunk({
          source,
          locator: `lines 1-${lines}`,
          when,
          agent,
          body: summaryBody,
        })
      );
    }
    const chatFile = await resolveAllowedSidecar(
      path.join(session.dir, 'chat_history.jsonl'),
      session.root
    );
    if (chatFile && !seenChats.has(chatFile.realPath)) {
      seenChats.add(chatFile.realPath);
      const chatSource = displayPath(chatFile.realPath, config, session.root);
      if (chatFileTooLarge(chatFile.size)) {
        skipped.push({
          path: chatSource,
          reason: 'too-large',
        });
      } else {
        try {
          const raw = (
            await readBoundedBytes(chatFile.realPath, CHAT_FILE_BYTE_CAP)
          ).toString('utf8');
          let turn = 0;
          let keptBytes = 0;
          for (const line of raw.split('\n')) {
            if (!line.trim()) continue;
            let row: { type?: unknown; content?: unknown };
            try {
              row = JSON.parse(line) as { type?: unknown; content?: unknown };
            } catch {
              continue;
            }
            if (!row || typeof row !== 'object' || isArray(row)) continue;
            const rowType = hasOwn(row, 'type') ? row.type : undefined;
            if (rowType !== 'user' && rowType !== 'assistant') continue;
            turn += 1;
            const rowContent = hasOwn(row, 'content') ? row.content : undefined;
            const text = textFromContent(rowContent).trim();
            if (!text || turnTooLarge(text)) continue;
            const size = Buffer.byteLength(text);
            if (keptBytes + size > SESSION_BYTE_CAP) break;
            keptBytes += size;
            const locator = `turn ${turn}`;
            digest.update(chatSource);
            digest.update('\0');
            digest.update(String(turn));
            digest.update('\0');
            digest.update(text);
            digest.update('\0');
            chunks.push(
              chunk({
                source: chatSource,
                locator,
                when,
                agent,
                body: text,
              })
            );
          }
        } catch (error) {
          if (error instanceof FileTooLargeError) {
            skipped.push({ path: chatSource, reason: 'too-large' });
          }
          // A session chat file may become unreadable between stat and read.
        }
      }
    }
  }
  return {
    scope: 'transcripts',
    chunks,
    sourceDigest: digest.digest('hex'),
    skipped,
  };
}

function chunk(input: {
  source: string;
  locator: string;
  when?: string;
  agent?: string;
  body: string;
}): IndexedChunk {
  return {
    scope: 'transcripts',
    source: input.source,
    locator: input.locator,
    ...(input.when ? { when: input.when } : {}),
    ...(input.agent ? { agent: input.agent } : {}),
    text: citationHeader(input),
  };
}

function summaryText(summary: SessionSummary): string {
  return [
    summary.agent_name ? `agent: ${summary.agent_name}` : '',
    summary.generated_title ? `title: ${summary.generated_title}` : '',
    summary.session_summary ? `summary: ${summary.session_summary}` : '',
    summary.created_at ? `created: ${summary.created_at}` : '',
    summary.updated_at ? `updated: ${summary.updated_at}` : '',
    summary.info?.cwd ? `cwd: ${summary.info.cwd}` : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

type SessionSummary = {
  agent_name?: string;
  generated_title?: string;
  session_summary?: string;
  created_at?: string;
  updated_at?: string;
  info?: { cwd?: string };
};

async function readSummary(filePath: string): Promise<SessionSummary> {
  let parsed: unknown;
  try {
    const raw = (await readBoundedBytes(filePath, FILE_BYTE_CAP))
      .toString('utf8')
      .replace(/^\uFEFF/, '');
    parsed = JSON.parse(raw);
  } catch {
    return Object.create(null) as SessionSummary;
  }
  if (!parsed || typeof parsed !== 'object' || isArray(parsed)) {
    return Object.create(null) as SessionSummary;
  }
  // Keep only own string fields on a null-prototype object so Object.prototype
  // properties never leak into session sorting or citation text.
  const record = parsed as Record<string, unknown>;
  const summary: SessionSummary = Object.create(null) as SessionSummary;
  for (const key of [
    'agent_name',
    'generated_title',
    'session_summary',
    'created_at',
    'updated_at',
  ] as const) {
    const value = hasOwn(record, key) ? record[key] : undefined;
    if (typeof value === 'string') summary[key] = value;
  }
  const info = hasOwn(record, 'info') ? record.info : undefined;
  if (info && typeof info === 'object' && !isArray(info)) {
    const cwd = hasOwn(info, 'cwd')
      ? (info as Record<string, unknown>).cwd
      : undefined;
    if (typeof cwd === 'string') summary.info = { cwd };
  }
  return summary;
}

function textFromContent(content: unknown): string {
  if (typeof content !== 'string') return '';
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return content;
  try {
    return textFromJson(JSON.parse(trimmed), 0);
  } catch {
    return content;
  }
}

function textFromJson(value: unknown, depth: number): string {
  if (depth > MAX_JSON_TEXT_DEPTH) return '';
  if (typeof value === 'string') return value;
  if (isArray(value)) {
    return value
      .map((item) => textFromJson(item, depth + 1))
      .filter((item) => item.length > 0)
      .join('\n');
  }
  if (!value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  const type = hasOwn(record, 'type') ? record.type : undefined;
  if (type === 'tool_use' || type === 'tool_result') return '';
  return ['text', 'content']
    .map((key) =>
      hasOwn(record, key) ? textFromJson(record[key], depth + 1) : ''
    )
    .filter((item) => item.length > 0)
    .join('\n');
}

function wantedFile(
  scope: 'files' | 'skills' | 'memory',
  root: string,
  abs: string
): boolean {
  const name = path.basename(abs);
  if (scope === 'skills') return name === 'SKILL.md';
  if (scope === 'memory') {
    const relative = path.relative(root, abs).split(path.sep).join('/');
    return (
      /(?:^|\/)topics\/[^/]+\.md$/u.test(relative) ||
      /(?:^|\/)observations\/_inbox\/[^/]+\.md$/u.test(relative)
    );
  }
  return FILE_EXTENSIONS.has(path.extname(name).toLowerCase());
}

async function walk(
  root: string,
  visit: (abs: string) => Promise<void>
): Promise<void> {
  const seen = new Set<string>();
  async function descend(directory: string): Promise<void> {
    const realDirectory = await realpath(directory);
    if (
      !isInsideRoot(root, realDirectory) ||
      seen.has(realDirectory) ||
      deniedResolvedPath(root, realDirectory)
    ) {
      return;
    }
    seen.add(realDirectory);
    const entries = await readdir(realDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (isDeniedPath(entry.name)) continue;
      const abs = path.join(realDirectory, entry.name);
      if (entry.isSymbolicLink()) {
        let target: string;
        try {
          target = await realpath(abs);
        } catch {
          continue;
        }
        if (!isInsideRoot(root, target) || deniedResolvedPath(root, target)) {
          continue;
        }
        let info;
        try {
          info = await stat(target);
        } catch {
          continue;
        }
        if (info.isDirectory()) await descend(target);
        else if (info.isFile()) await visit(target);
        continue;
      }
      if (entry.isDirectory()) {
        await descend(abs);
        continue;
      }
      if (entry.isFile()) await visit(abs);
    }
  }
  await descend(root);
}

async function resolveAllowedSidecar(
  candidatePath: string,
  scopeRoot: string
): Promise<{ realPath: string; size: number } | null> {
  let realPath: string;
  try {
    realPath = await realpath(candidatePath);
  } catch {
    return null;
  }
  if (
    !isInsideRoot(scopeRoot, realPath) ||
    deniedResolvedPath(scopeRoot, realPath)
  ) {
    return null;
  }
  let info;
  try {
    info = await stat(realPath);
  } catch {
    return null;
  }
  if (!info.isFile()) return null;
  return { realPath, size: info.size };
}

function deniedResolvedPath(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== '' && isDeniedPath(relative);
}

async function realpathOrSelf(target: string): Promise<string> {
  try {
    return await realpath(target);
  } catch {
    return target;
  }
}

function displayPath(
  abs: string,
  config: BoxConfig,
  scopeRoot: string
): string {
  if (isInsideRoot(config.grokHome, abs)) {
    return path.relative(config.grokHome, abs).split(path.sep).join('/');
  }
  const relative = path.relative(scopeRoot, abs).split(path.sep).join('/');
  return `${path.basename(scopeRoot)}/${relative}`;
}

function assertNoSecrets(chunks: readonly IndexedChunk[]): void {
  for (const chunk of chunks) {
    // Check both chunk text and citation/meta fields so build matches checkKnowledgePublishV5.
    const candidateText = [
      chunk.text,
      chunk.scope,
      chunk.source,
      chunk.locator,
      chunk.when,
      chunk.agent,
    ]
      .filter(
        (value): value is string =>
          typeof value === 'string' && value.length > 0
      )
      .join('\n');
    const matched = matchKnowledgePublishSecretsV5(candidateText);
    if (matched.length > 0) {
      throw new BoxError(
        'BOX_SECRET',
        `Indexed content matched a publish secret check (${matched.join(', ')}). No new image was written.`
      );
    }
  }
}

export function utf8(text: string): Uint8Array {
  return encoder.encode(text);
}
