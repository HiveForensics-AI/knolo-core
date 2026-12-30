import { createHash, type Hash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { types as utilTypes } from 'node:util';
import {
  matchKnowledgePublishSecretsV5,
  openKnowledgeImageV5,
} from '@knolo/core';
import { citationHeader, sliceText } from './chunk.js';
import type { BoxConfig, BoxScopeName } from './config.js';
import { isDeniedPath, isDeniedScopeRoot, isInsideRoot } from './deny.js';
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

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/u;
const FILE_EXTENSIONS = new Set(['.md', '.mdx', '.txt', '.markdown']);
const PRIVATE_BUNDLED_SCOPES = new Set(['memory', 'transcripts']);
const DENIED_CONTENT_ROLES = new Set([
  'developer',
  'function',
  'system',
  'tool',
]);
const DENIED_CONTENT_BLOCK_TYPES = new Set([
  'code_execution_result',
  'developer',
  'executable_code',
  'function_call',
  'function_call_output',
  'function_response',
  'mcp_approval_request',
  'mcp_approval_response',
  'mcp_list_tools',
  'reasoning',
  'reasoning_summary',
  'redacted_thinking',
  'system',
  'thinking',
  'thought',
  'tool_call',
  'tool_error',
  'tool_invocation',
  'tool_output',
  'tool_response',
  'tool_result',
  'tool_use',
]);
const DENIED_CONTENT_BLOCK_SUFFIXES = [
  '_call',
  '_call_output',
  '_call_result',
  '_tool_call',
  '_tool_error',
  '_tool_invocation',
  '_tool_output',
  '_tool_response',
  '_tool_result',
  '_tool_result_error',
  '_tool_use',
] as const;
const MAX_JSON_CONTENT_DEPTH = 64;
const MAX_JSON_CONTENT_NODES = 10_000;
// Refuse trailing-component symlink swaps (O_NOFOLLOW) and avoid blocking on
// POSIX named pipes (O_NONBLOCK) when reading already-resolved regular files.
const READ_OPEN_FLAGS =
  fsConstants.O_RDONLY |
  (fsConstants.O_NOFOLLOW ?? 0) |
  (fsConstants.O_NONBLOCK ?? 0);
const encoder = new TextEncoder();

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_ITER_NEXT = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const STRING_ITER_NEXT = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const REGEXP_ITER_NEXT =
  typeof ''.matchAll === 'function'
    ? OBJ_GET_PROTO(''.matchAll(/a/g)).next
    : undefined;
const URLSP_TO_STRING =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const SENTINEL_OBJ = {};

function protoGetter(
  ctorName: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const ctor = (globalThis as Record<string, unknown>)[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = (ctor as { prototype?: unknown }).prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const EXTRA_BRAND_PROBES: ReadonlyArray<
  readonly [((...args: never[]) => unknown) | undefined, readonly unknown[]]
> = [
  [WEAK_REF_DEREF, []],
  [FINALIZATION_REGISTRY_UNREGISTER, [SENTINEL_OBJ]],
  [ARRAY_ITER_NEXT, []],
  [STRING_ITER_NEXT, []],
  [REGEXP_ITER_NEXT, []],
  [URLSP_TO_STRING, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
];

function hasExoticBrand(value: object): boolean {
  try {
    if (
      utilTypes.isNativeError(value) ||
      utilTypes.isPromise(value) ||
      utilTypes.isDate(value) ||
      utilTypes.isRegExp(value) ||
      utilTypes.isMap(value) ||
      utilTypes.isSet(value) ||
      utilTypes.isWeakMap(value) ||
      utilTypes.isWeakSet(value) ||
      utilTypes.isMapIterator(value) ||
      utilTypes.isSetIterator(value) ||
      utilTypes.isAnyArrayBuffer(value) ||
      utilTypes.isArrayBufferView(value) ||
      utilTypes.isBoxedPrimitive(value) ||
      utilTypes.isArgumentsObject(value) ||
      utilTypes.isModuleNamespaceObject(value) ||
      utilTypes.isGeneratorObject(value) ||
      utilTypes.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  for (const [probe, args] of EXTRA_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args as unknown[]);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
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
  const scopes: BoxConfig['scopes'] = {
    files: { roots: [] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  };
  scopes[input.scope] = { roots: [...input.roots] };
  const config: BoxConfig = {
    output: input.grokHome,
    grokHome: input.grokHome,
    agents: ['box'],
    scopes,
  };
  try {
    const corpora = await collectCorpora(config);
    const corpus = corpora.find((item) => item.scope === input.scope);
    if (!corpus) return { sourceDigest: null, missingRoot: true };
    return {
      sourceDigest: corpus.sourceDigest,
      missingRoot: scopeMissingRoot(input.roots, corpus),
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
  try {
    if (error instanceof BoxError && error.code === 'BOX_SECRET') return true;
  } catch {
    return false;
  }
  if (!error || typeof error !== 'object') return false;
  let rawCode: unknown;
  try {
    rawCode = 'code' in error ? (error as { code?: unknown }).code : undefined;
  } catch {
    return false;
  }
  if (typeof rawCode !== 'string') return false;
  return (
    rawCode === 'ENOENT' ||
    rawCode === 'EACCES' ||
    rawCode === 'EPERM' ||
    rawCode === 'ENOTDIR' ||
    rawCode === 'EISDIR' ||
    rawCode === 'ELOOP' ||
    rawCode === 'ENXIO' ||
    rawCode === 'EOPNOTSUPP'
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
  if (
    typeof limit !== 'number' ||
    !Number.isSafeInteger(limit) ||
    Object.is(limit, -0) ||
    limit < 0
  ) {
    throw new RangeError('limit must be a non-negative safe integer.');
  }
  let isArr = false;
  let len: unknown = 0;
  try {
    isArr = ARRAY_IS_ARRAY(sessions);
    if (isArr) len = sessions.length;
  } catch {
    isArr = false;
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0
  ) {
    throw new TypeError('sessions must be a dense array.');
  }
  const snapshot: Array<{ session: T; updatedAt: string; path: string }> = [];
  for (let index = 0; index < len; index += 1) {
    let hasItem = false;
    let item: unknown;
    try {
      hasItem = REFLECT_APPLY(HAS_OWN, sessions, [index]);
      item = hasItem ? sessions[index] : undefined;
    } catch {
      throw new TypeError('sessions must be a dense array.');
    }
    if (!hasItem || !isPlainRecord(item)) {
      throw new TypeError(
        'sessions must contain objects with string updatedAt and path.'
      );
    }
    let updatedAt: unknown;
    let sessionPath: unknown;
    try {
      updatedAt = REFLECT_APPLY(HAS_OWN, item, ['updatedAt'])
        ? item.updatedAt
        : undefined;
      sessionPath = REFLECT_APPLY(HAS_OWN, item, ['path'])
        ? item.path
        : undefined;
    } catch {
      throw new TypeError(
        'sessions must contain objects with string updatedAt and path.'
      );
    }
    if (typeof updatedAt !== 'string' || typeof sessionPath !== 'string') {
      throw new TypeError(
        'sessions must contain objects with string updatedAt and path.'
      );
    }
    snapshot.push({
      session: item as T,
      updatedAt,
      path: sessionPath,
    });
  }
  let endLen: unknown;
  try {
    endLen = sessions.length;
  } catch {
    throw new TypeError('sessions must be a dense array.');
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError('sessions must be a dense array.');
  }
  // A tie at the cap decides which sessions enter the image. Compare UTF-8
  // bytes so changing the host locale cannot change that selection.
  return snapshot
    .map(({ session, updatedAt, path: sessionPath }) => ({
      session,
      ...sessionTimestamp(updatedAt),
      pathKey: Buffer.from(sessionPath, 'utf8'),
    }))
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
    if (isDeniedScopeRoot(realRoot, scope)) continue;
    await walk(realRoot, async (abs) => {
      if (!wantedFile(scope, realRoot, abs)) return;
      if (seenFiles.has(abs)) return;
      seenFiles.add(abs);
      const allowed = await resolveAllowedSidecar(abs, realRoot);
      if (!allowed) return;
      if (allowed.size > FILE_BYTE_CAP) {
        skipped.push({
          path: displayPath(allowed.realPath, config, realRoot),
          reason: 'too-large',
        });
        return;
      }
      const source = displayPath(allowed.realPath, config, realRoot);
      files.push({
        abs: allowed.realPath,
        source,
        root: realRoot,
        key: Buffer.from(source),
      });
    });
  }
  // The digest depends on order. Sort by the exact bytes fed into the hash.
  files.sort((left, right) => Buffer.compare(left.key, right.key));
  const chunks: IndexedChunk[] = [];
  const digest = createHash('sha256');
  for (const file of files) {
    const allowed = await resolveAllowedSidecar(file.abs, file.root);
    if (!allowed || allowed.realPath !== file.abs) continue;
    const read = await readBoundedFile(
      allowed.realPath,
      FILE_BYTE_CAP,
      allowed
    );
    if (!read.ok) {
      if (read.reason === 'too-large') {
        skipped.push({ path: file.source, reason: 'too-large' });
        continue;
      }
      throw read.error;
    }
    const text = read.bytes.toString('utf8');
    digest.update(file.key);
    digest.update('\0');
    digest.update(text);
    digest.update('\0');
    const markdown = path.extname(file.abs).toLowerCase() !== '.txt';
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
  const read = await readBoundedFile(
    imageFile.realPath,
    FILE_BYTE_CAP,
    imageFile
  );
  if (!read.ok) {
    if (read.reason === 'too-large') {
      skipped.push({ path: imageSource, reason: 'too-large' });
    }
    return [];
  }
  const bytes = read.bytes;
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
    const meta =
      object.meta && typeof object.meta === 'object' ? object.meta : undefined;
    const rawScope = meta ? ownField(meta, 'scope') : undefined;
    if (typeof rawScope === 'string' && CONTROL_CHAR_RE.test(rawScope)) {
      throw new BoxError(
        'BOX_SECRET',
        `Bundled skill image ${imageSource} contains an invalid scope metadata value and cannot be indexed into skills. No new image was written.`
      );
    }
    const objectScope =
      typeof rawScope === 'string' ? rawScope.trim().toLowerCase() : '';
    if (PRIVATE_BUNDLED_SCOPES.has(objectScope)) {
      throw new BoxError(
        'BOX_SECRET',
        `Bundled skill image ${imageSource} contains private scope ${objectScope} and cannot be indexed into skills. No new image was written.`
      );
    }
    for (const key of ['path', 'source'] as const) {
      const metaPath = meta ? ownField(meta, key) : undefined;
      if (typeof metaPath === 'string' && isDeniedPath(metaPath)) {
        throw new BoxError(
          'BOX_SECRET',
          `Bundled skill image ${imageSource} contains a chunk from denied ${key} and cannot be indexed into skills. No new image was written.`
        );
      }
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
    if (isDeniedScopeRoot(realRoot, 'transcripts')) continue;
    await walk(realRoot, async (abs) => {
      if (path.basename(abs) !== 'summary.json') return;
      const summaryFile = await resolveAllowedSidecar(abs, realRoot);
      if (!summaryFile) return;
      const dir = path.dirname(summaryFile.realPath);
      if (seenSessions.has(dir)) return;
      seenSessions.add(dir);
      const summaryResult = await readSummary(
        summaryFile.realPath,
        summaryFile
      );
      if (summaryResult.tooLarge) {
        skipped.push({
          path: displayPath(summaryFile.realPath, config, realRoot),
          reason: 'too-large',
        });
        return;
      }
      found.push({
        dir,
        root: realRoot,
        updatedAt:
          summaryResult.summary.updated_at ??
          summaryResult.summary.created_at ??
          '',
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
    const summaryFile = await resolveAllowedSidecar(
      path.join(session.dir, 'summary.json'),
      session.root
    );
    if (!summaryFile) continue;
    const source = displayPath(summaryFile.realPath, config, session.root);
    const summaryResult = await readSummary(summaryFile.realPath, summaryFile);
    if (summaryResult.tooLarge) {
      skipped.push({ path: source, reason: 'too-large' });
      continue;
    }
    const summary = summaryResult.summary;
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
        const chatRead = await readBoundedFile(
          chatFile.realPath,
          CHAT_FILE_BYTE_CAP,
          chatFile
        );
        if (!chatRead.ok) {
          if (chatRead.reason === 'too-large') {
            skipped.push({
              path: chatSource,
              reason: 'too-large',
            });
          }
        } else {
          const raw = chatRead.bytes.toString('utf8');
          let turn = 0;
          let keptBytes = 0;
          for (const rawLine of raw.split('\n')) {
            const line = rawLine.replace(/^\uFEFF/u, '');
            if (!line.trim()) continue;
            let parsedRow: unknown;
            try {
              parsedRow = JSON.parse(line);
            } catch {
              continue;
            }
            if (
              !parsedRow ||
              typeof parsedRow !== 'object' ||
              Array.isArray(parsedRow)
            ) {
              continue;
            }
            const row = parsedRow as Record<string, unknown>;
            const rowType = ownField(row, 'type');
            if (rowType !== 'user' && rowType !== 'assistant') continue;
            turn += 1;
            const text = textFromContent(ownField(row, 'content')).trim();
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

function ownField(record: Record<string, unknown>, key: string): unknown {
  try {
    return REFLECT_APPLY(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

async function readSummary(
  filePath: string,
  expected?: FileIdentity
): Promise<{ summary: SessionSummary; tooLarge: boolean }> {
  const read = await readBoundedFile(filePath, FILE_BYTE_CAP, expected);
  if (!read.ok) {
    return { summary: {}, tooLarge: read.reason === 'too-large' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(read.bytes.toString('utf8').replace(/^\uFEFF/u, ''));
  } catch {
    return { summary: {}, tooLarge: false };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { summary: {}, tooLarge: false };
  }
  // Keep only string fields. A number or object here (an epoch timestamp, a
  // hand-edited file) must not reach the session sort or the citation text.
  const record = parsed as Record<string, unknown>;
  const summary: SessionSummary = {};
  for (const key of [
    'agent_name',
    'generated_title',
    'session_summary',
    'created_at',
    'updated_at',
  ] as const) {
    const value = ownField(record, key);
    if (typeof value === 'string') summary[key] = value;
  }
  const info = ownField(record, 'info');
  if (info && typeof info === 'object' && !Array.isArray(info)) {
    const cwd = ownField(info as Record<string, unknown>, 'cwd');
    if (typeof cwd === 'string') summary.info = { cwd };
  }
  return { summary, tooLarge: false };
}

function normalizeContentBlockType(rawType: string): string {
  return rawType
    .trim()
    .replace(/([A-Z]+)([A-Z][a-z])/gu, '$1_$2')
    .replace(/([a-z0-9])([A-Z])/gu, '$1_$2')
    .replace(/[-.\s_]+/gu, '_')
    .toLowerCase();
}

function isDeniedContentBlockType(blockType: string): boolean {
  if (!blockType) return false;
  if (DENIED_CONTENT_BLOCK_TYPES.has(blockType)) return true;
  return DENIED_CONTENT_BLOCK_SUFFIXES.some((suffix) =>
    blockType.endsWith(suffix)
  );
}

function textFromContent(content: unknown): string {
  if (typeof content !== 'string') return '';
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return content;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    if (error instanceof RangeError) return '';
    return content;
  }
  return textFromJson(parsed);
}

type JsonTraversalFrame =
  | { kind: 'value'; value: unknown; depth: number }
  | { kind: 'array'; items: readonly unknown[]; index: number; depth: number };

function textFromJson(root: unknown): string {
  const parts: string[] = [];
  const stack: JsonTraversalFrame[] = [
    { kind: 'value', value: root, depth: 0 },
  ];
  let visited = 0;
  while (stack.length > 0) {
    const frame = stack.pop();
    if (!frame) continue;
    if (frame.kind === 'array') {
      const idx = frame.index;
      let hasItem = false;
      let item: unknown;
      try {
        hasItem = REFLECT_APPLY(HAS_OWN, frame.items, [idx]);
        item = hasItem ? frame.items[idx] : undefined;
      } catch {
        continue;
      }
      frame.index += 1;
      if (frame.index < frame.items.length) {
        stack.push(frame);
      }
      if (hasItem) {
        stack.push({ kind: 'value', value: item, depth: frame.depth });
      }
      continue;
    }
    visited += 1;
    if (visited > MAX_JSON_CONTENT_NODES) break;
    const { value, depth } = frame;
    if (typeof value === 'string') {
      if (value.length > 0) parts.push(value);
      continue;
    }
    if (depth >= MAX_JSON_CONTENT_DEPTH) continue;
    let isArr = false;
    try {
      isArr = ARRAY_IS_ARRAY(value);
    } catch {
      continue;
    }
    if (isArr) {
      if ((value as readonly unknown[]).length > 0) {
        stack.push({
          kind: 'array',
          items: value as readonly unknown[],
          index: 0,
          depth: depth + 1,
        });
      }
      continue;
    }
    if (!value || typeof value !== 'object') continue;
    const record = value as Record<string, unknown>;
    const rawRole = ownField(record, 'role');
    const role =
      typeof rawRole === 'string' ? rawRole.trim().toLowerCase() : '';
    if (DENIED_CONTENT_ROLES.has(role)) continue;
    const rawType = ownField(record, 'type');
    const blockType =
      typeof rawType === 'string' ? normalizeContentBlockType(rawType) : '';
    if (isDeniedContentBlockType(blockType)) continue;
    const nestedContent = ownField(record, 'content');
    if (nestedContent !== undefined) {
      stack.push({ kind: 'value', value: nestedContent, depth: depth + 1 });
    }
    const nestedText = ownField(record, 'text');
    if (nestedText !== undefined) {
      stack.push({ kind: 'value', value: nestedText, depth: depth + 1 });
    }
  }
  return parts.join('\n');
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

export type FileIdentity = {
  dev: bigint;
  ino: bigint;
};

export type AllowedSidecar = FileIdentity & {
  realPath: string;
  size: number;
};

export async function resolveAllowedSidecar(
  candidatePath: string,
  scopeRoot: string
): Promise<AllowedSidecar | null> {
  if (
    typeof candidatePath !== 'string' ||
    typeof scopeRoot !== 'string' ||
    !candidatePath ||
    !scopeRoot ||
    CONTROL_CHAR_RE.test(candidatePath) ||
    CONTROL_CHAR_RE.test(scopeRoot)
  ) {
    return null;
  }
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
    info = await stat(realPath, { bigint: true });
  } catch {
    return null;
  }
  if (!info.isFile()) return null;
  return {
    realPath,
    size: Number(info.size),
    dev: info.dev,
    ino: info.ino,
  };
}

export type BoundedReadResult =
  | { ok: true; bytes: Buffer }
  | { ok: false; reason: 'too-large' }
  | { ok: false; reason: 'changed'; error: NodeJS.ErrnoException }
  | { ok: false; reason: 'error'; error: unknown };

export async function readBoundedFile(
  filePath: string,
  maxBytes: number,
  expected?: FileIdentity
): Promise<BoundedReadResult> {
  if (
    typeof filePath !== 'string' ||
    !filePath ||
    CONTROL_CHAR_RE.test(filePath)
  ) {
    return {
      ok: false,
      reason: 'error',
      error: new TypeError('filePath must be a non-empty valid string.'),
    };
  }
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
    maxBytes < 0
  ) {
    return {
      ok: false,
      reason: 'error',
      error: new RangeError('maxBytes must be a non-negative safe integer.'),
    };
  }
  let expectedDev: bigint | undefined;
  let expectedIno: bigint | undefined;
  if (expected !== undefined) {
    if (!isPlainRecord(expected)) {
      return {
        ok: false,
        reason: 'error',
        error: new TypeError(
          'expected file identity must be a plain object with bigint dev and ino.'
        ),
      };
    }
    let rawDev: unknown;
    let rawIno: unknown;
    try {
      rawDev = REFLECT_APPLY(HAS_OWN, expected, ['dev'])
        ? expected.dev
        : undefined;
      rawIno = REFLECT_APPLY(HAS_OWN, expected, ['ino'])
        ? expected.ino
        : undefined;
    } catch {
      return {
        ok: false,
        reason: 'error',
        error: new TypeError(
          'expected file identity must be a plain object with bigint dev and ino.'
        ),
      };
    }
    if (typeof rawDev !== 'bigint' || typeof rawIno !== 'bigint') {
      return {
        ok: false,
        reason: 'error',
        error: new TypeError(
          'expected file identity must be a plain object with bigint dev and ino.'
        ),
      };
    }
    expectedDev = rawDev;
    expectedIno = rawIno;
  }
  let handle;
  try {
    handle = await open(filePath, READ_OPEN_FLAGS);
    const info = await handle.stat({ bigint: true });
    if (!info.isFile()) {
      const code = info.isDirectory() ? 'EISDIR' : 'ENOTDIR';
      return {
        ok: false,
        reason: 'error',
        error: Object.assign(new Error(`Not a regular file: ${filePath}`), {
          code,
        }),
      };
    }
    if (
      expectedDev !== undefined &&
      expectedIno !== undefined &&
      (info.dev !== expectedDev || info.ino !== expectedIno)
    ) {
      return {
        ok: false,
        reason: 'changed',
        error: Object.assign(
          new Error(`File identity changed while opening: ${filePath}`),
          { code: 'ELOOP' }
        ),
      };
    }
    const byteCap = BigInt(maxBytes);
    if (info.size > byteCap) return { ok: false, reason: 'too-large' };
    const chunks: Uint8Array[] = [];
    let total = 0;
    const chunkSize = Math.min(Math.max(maxBytes + 1, 1024), 64 * 1024);
    const buffer = Buffer.alloc(chunkSize);
    while (true) {
      const remaining = Math.max(1, maxBytes - total + 1);
      const toRead = Math.min(buffer.length, remaining);
      const { bytesRead } = await handle.read(buffer, 0, toRead, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) return { ok: false, reason: 'too-large' };
      chunks.push(Uint8Array.from(buffer.subarray(0, bytesRead)));
    }
    return { ok: true, bytes: Buffer.concat(chunks, total) };
  } catch (error) {
    return { ok: false, reason: 'error', error };
  } finally {
    await handle?.close().catch(() => undefined);
  }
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
