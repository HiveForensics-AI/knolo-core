import { createHash, randomBytes } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5, type KnowledgePolicyV1 } from '@knolo/core';
import { SCOPE_NAMES, type BoxConfig, type BoxScopeName } from './config.js';
import { withBuildLock } from './build-lock.js';
import { BoxError } from './errors.js';
import {
  collectCorpora,
  digestScopeSources,
  scopeRootsAllMissing,
  utf8,
} from './sources.js';

export const MAX_AUDIT_RECORDS = 10_000;
export const MAX_AUDIT_BYTES = 256 * 1024 * 1024;

export type BoxPin = {
  sha256: string;
  stateRoot: string;
  builtAt: string;
  sourceDigest: string;
};

export type BoxPins = {
  version: 1;
  scopes: Partial<Record<BoxScopeName, BoxPin>>;
  skipped: Array<{
    path: string;
    reason: 'missing-root' | 'too-large' | 'unreadable-image';
  }>;
  emptyDigests?: Partial<Record<BoxScopeName, string>>;
};

type StagedArtifact = {
  live: string;
  temp: string;
  data?: Uint8Array | string;
  mode: number;
  remove: boolean;
};

export type BoxAutoRebuild = {
  at: string;
  ok: boolean;
  reason?: string;
};

export type BoxScopeStatus = {
  id: BoxScopeName;
  stateRoot: string;
  builtAt: string;
  pinMatches: boolean;
  stale: boolean;
  lastAutoRebuild: BoxAutoRebuild | null;
};

const AUTO_REBUILD_INTERVAL_MS = 2_000;

const PRIVATE_SCOPES = new Set<BoxScopeName>(['memory', 'transcripts']);

export function boxPolicy(): KnowledgePolicyV1 {
  return {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'box:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'box:reader',
        kind: 'chunk',
      },
    ],
  };
}

export async function buildBox(
  config: BoxConfig,
  now?: Date
): Promise<BoxPins> {
  return withBuildLock(config.output, () =>
    buildBoxUnlocked(config, now ?? new Date())
  );
}

// Only called while the output lock is held. ensureFresh must keep its checks
// and rebuild in the same transaction without acquiring the lock twice.
async function buildBoxUnlocked(
  config: BoxConfig,
  now: Date
): Promise<BoxPins> {
  const corpora = await collectCorpora(config);
  const previous = await readPins(config.output);
  await mkdir(config.output, { recursive: true, mode: 0o700 });
  const auditDir = path.join(config.output, 'audit');
  await mkdir(auditDir, { recursive: true, mode: 0o700 });
  const policy = boxPolicy();
  const policyPath = path.join(config.output, 'policy.json');
  const scopes: BoxPins['scopes'] = {};
  const emptyDigests: Partial<Record<BoxScopeName, string>> = {};
  const skipped = corpora.flatMap((corpus) => corpus.skipped);
  const artifacts: StagedArtifact[] = [
    stagedFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`),
  ];
  for (const corpus of corpora) {
    if (corpus.chunks.length === 0) {
      if (!scopeRootsAllMissing(config.scopes[corpus.scope].roots, corpus)) {
        emptyDigests[corpus.scope] = corpus.sourceDigest;
      }
      continue;
    }
    const imagePath = path.join(config.output, `${corpus.scope}.v5`);
    const prior = previous.scopes[corpus.scope];
    if (
      prior &&
      prior.sourceDigest === corpus.sourceDigest &&
      (await pinMatches(config.output, corpus.scope, prior))
    ) {
      scopes[corpus.scope] = prior;
      continue;
    }
    const image = createKnowledgeImageV5({
      actor: 'knolo-box',
      policy,
      objects: corpus.chunks.map((item) => ({
        kind: 'chunk' as const,
        bytes: utf8(item.text),
        meta: {
          scope: item.scope,
          path: item.source,
          locator: item.locator,
          ...(item.when ? { when: item.when } : {}),
          ...(item.agent ? { agent: item.agent } : {}),
        },
      })),
    });
    scopes[corpus.scope] = {
      sha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      builtAt: now.toISOString(),
      sourceDigest: corpus.sourceDigest,
    };
    artifacts.push(stagedFile(imagePath, image.bytes));
  }
  const pins: BoxPins = {
    version: 1,
    scopes,
    skipped,
    ...(Object.keys(emptyDigests).length > 0 ? { emptyDigests } : {}),
  };
  artifacts.push(
    stagedFile(
      path.join(config.output, 'pins.json'),
      `${JSON.stringify(pins, null, 2)}\n`
    ),
    ...mcpArtifacts(config, pins, policyPath, auditDir)
  );
  await publishArtifacts(artifacts);
  return pins;
}

export async function boxStatus(
  config: BoxConfig,
  now?: Date
): Promise<BoxScopeStatus[]> {
  const lastAutoRebuild = await ensureFresh(config, now);
  const pins = await readPins(config.output);
  const scopes: BoxScopeStatus[] = [];
  for (const name of SCOPE_NAMES) {
    const pin = pins.scopes[name];
    if (!pin) continue;
    const digest = await readScopeDigest(
      config,
      name,
      pin,
      pins.emptyDigests?.[name]
    );
    scopes.push({
      id: name,
      stateRoot: pin.stateRoot,
      builtAt: pin.builtAt,
      pinMatches: await pinMatches(config.output, name, pin),
      stale: digest.stale,
      lastAutoRebuild,
    });
  }
  return scopes;
}

export type BoxVerifyScope = {
  id: BoxScopeName;
  stateRoot: string;
  builtAt: string;
  pinMatches: boolean;
  stale: boolean;
};

export type BoxVerifyReport = {
  ok: boolean;
  strict: boolean;
  scopes: BoxVerifyScope[];
  reason?: string;
};

/**
 * Checks every pinned image against `pins.json` without writing anything.
 * Unlike `boxStatus`, it never triggers an auto-rebuild, so a failed check
 * leaves the files exactly as they were for inspection.
 */
export async function verifyBox(
  config: BoxConfig,
  options: { strict?: boolean } = {}
): Promise<BoxVerifyReport> {
  const strict = options.strict === true;
  const pins = await readPins(config.output);
  const scopes: BoxVerifyScope[] = [];
  for (const name of SCOPE_NAMES) {
    const pin = pins.scopes[name];
    if (!pin) continue;
    const digest = await readScopeDigest(
      config,
      name,
      pin,
      pins.emptyDigests?.[name]
    );
    scopes.push({
      id: name,
      stateRoot: pin.stateRoot,
      builtAt: pin.builtAt,
      pinMatches: await pinMatches(config.output, name, pin),
      stale: digest.stale,
    });
  }
  if (scopes.length === 0) {
    return {
      ok: false,
      strict,
      scopes,
      reason: 'No pinned images. Run knolo-box build first.',
    };
  }
  const mismatched = scopes.filter((scope) => !scope.pinMatches);
  if (mismatched.length > 0) {
    return {
      ok: false,
      strict,
      scopes,
      reason: `Image does not match its pin: ${mismatched
        .map((scope) => scope.id)
        .join(', ')}.`,
    };
  }
  if (!strict) return { ok: true, strict, scopes };
  // A scope with no image is still stale once it gains text, the same way
  // changedScopes (watch, ensure-fresh) decides to rebuild it.
  const stale: BoxScopeName[] = [];
  for (const name of SCOPE_NAMES) {
    const pinned = scopes.find((scope) => scope.id === name);
    if (pinned) {
      if (pinned.stale) stale.push(name);
      continue;
    }
    const digest = await readScopeDigest(
      config,
      name,
      undefined,
      pins.emptyDigests?.[name]
    );
    if (digest.blocked || digest.stale) stale.push(name);
  }
  if (stale.length > 0) {
    return {
      ok: false,
      strict,
      scopes,
      reason: `Sources changed since the last build: ${stale.join(', ')}.`,
    };
  }
  return { ok: true, strict, scopes };
}

export async function ensureFresh(
  config: BoxConfig,
  now?: Date
): Promise<BoxAutoRebuild | null> {
  if (config.autoRebuild !== true) return null;
  return withBuildLock(config.output, () =>
    ensureFreshUnlocked(config, now ?? new Date())
  );
}

async function ensureFreshUnlocked(
  config: BoxConfig,
  now: Date
): Promise<BoxAutoRebuild | null> {
  const previous = await readAutoRebuild(config.output);
  if (previous && withinAutoRebuildInterval(previous, now)) {
    return previous;
  }
  const result = await rebuildChangedUnlocked(config, now);
  if (!result) return previous;
  return result.reason
    ? { at: result.at, ok: result.ok, reason: result.reason }
    : { at: result.at, ok: result.ok };
}

export type BoxRebuild = BoxAutoRebuild & { scopes: BoxScopeName[] };

/**
 * Rebuild when at least one scope's source fingerprint differs from its pin.
 * Returns null and writes nothing when every scope is fresh. Otherwise it
 * records the attempt in `auto-rebuild.json`, so `knolo-box status` reports
 * it as `lastAutoRebuild`, and returns the scopes that had changed. A failed
 * build leaves the previous images and pins in place.
 */
export async function rebuildChanged(
  config: BoxConfig,
  now?: Date
): Promise<BoxRebuild | null> {
  return withBuildLock(config.output, () =>
    rebuildChangedUnlocked(config, now ?? new Date())
  );
}

// Called only by entry points that already hold the output lock.
async function rebuildChangedUnlocked(
  config: BoxConfig,
  now: Date
): Promise<BoxRebuild | null> {
  const scopes = await changedScopes(config);
  if (scopes.length === 0) return null;
  const at = now.toISOString();
  await writeAutoRebuild(config.output, {
    version: 1,
    at,
    ok: false,
    reason: 'rebuild did not finish',
  });
  try {
    await buildBoxUnlocked(config, now);
    await writeAutoRebuild(config.output, { version: 1, at, ok: true });
    return { at, ok: true, scopes };
  } catch (error) {
    const reason = rebuildReason(error);
    await writeAutoRebuild(config.output, {
      version: 1,
      at,
      ok: false,
      reason,
    });
    return { at, ok: false, reason, scopes };
  }
}

export function mcpConfig(
  config: BoxConfig,
  pins: BoxPins,
  policyPath: string,
  auditDir: string,
  shared: boolean
) {
  const mounts = SCOPE_NAMES.flatMap((name) => {
    if (shared && PRIVATE_SCOPES.has(name)) return [];
    const pin = pins.scopes[name];
    if (!pin) return [];
    return [
      {
        id: name,
        path: path.join(config.output, `${name}.v5`),
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath,
        agents: mountAgents(config, name),
        principal: 'box:reader',
        builtAt: pin.builtAt,
        sourceDigest: pin.sourceDigest,
        sourceRoots: config.scopes[name].roots.map((root) =>
          path.resolve(root)
        ),
      },
    ];
  });
  const agentId = config.agentId ?? 'box';
  return {
    agentId,
    ...(config.sessionId ? { sessionId: config.sessionId } : {}),
    ...(config.autoRebuild === true && config.configPath
      ? {
          autoRebuild: {
            command: process.execPath,
            args: [boxBinPath(), 'ensure-fresh', '--config', config.configPath],
          },
        }
      : {}),
    grokHome: config.grokHome,
    auditDir,
    maxAuditRecords: MAX_AUDIT_RECORDS,
    maxAuditBytes: MAX_AUDIT_BYTES,
    mounts,
  };
}

function mountAgents(config: BoxConfig, name: BoxScopeName): string[] {
  const agentId = config.agentId ?? 'box';
  if (PRIVATE_SCOPES.has(name)) return [agentId];
  return [...new Set([agentId, ...config.agents])];
}

function boxBinPath(): string {
  return fileURLToPath(new URL('../bin/knolo-box.mjs', import.meta.url));
}

function mcpArtifacts(
  config: BoxConfig,
  pins: BoxPins,
  policyPath: string,
  auditDir: string
): StagedArtifact[] {
  return [
    { filePath: path.join(config.output, 'knolo-mcp.json'), shared: false },
    {
      filePath: path.join(config.output, 'knolo-mcp-shared.json'),
      shared: true,
    },
  ].map(({ filePath, shared }) => {
    const value = mcpConfig(config, pins, policyPath, auditDir, shared);
    if (value.mounts.length === 0) {
      return {
        live: filePath,
        temp: `${filePath}.next`,
        mode: 0o600,
        remove: true,
      };
    }
    return stagedFile(filePath, `${JSON.stringify(value, null, 2)}\n`);
  });
}

function stagedFile(live: string, data: Uint8Array | string): StagedArtifact {
  return { live, temp: `${live}.next`, data, mode: 0o600, remove: false };
}

async function publishArtifacts(artifacts: StagedArtifact[]): Promise<void> {
  const written: string[] = [];
  try {
    for (const artifact of artifacts) {
      if (artifact.remove || artifact.data === undefined) continue;
      await writeFile(artifact.temp, artifact.data, { mode: artifact.mode });
      written.push(artifact.temp);
    }
  } catch (error) {
    await discardTemps(written);
    throw error;
  }

  const backups: Array<{ live: string; backup: string }> = [];
  const installed: string[] = [];
  try {
    for (const artifact of artifacts) {
      const backup = `${artifact.live}.prev`;
      try {
        await rename(artifact.live, backup);
        backups.push({ live: artifact.live, backup });
      } catch (error) {
        if (!isEnoent(error)) throw error;
      }
      if (artifact.remove) continue;
      await rename(artifact.temp, artifact.live);
      installed.push(artifact.live);
    }
  } catch (error) {
    for (const live of installed.reverse()) {
      await rm(live, { force: true }).catch(() => undefined);
    }
    for (const item of backups.reverse()) {
      await rename(item.backup, item.live).catch(() => undefined);
    }
    await discardTemps(written);
    throw error;
  }
  await Promise.all(
    backups.map((item) =>
      rm(item.backup, { force: true }).catch(() => undefined)
    )
  );
}

async function discardTemps(temps: readonly string[]): Promise<void> {
  await Promise.all(
    temps.map((temp) => rm(temp, { force: true }).catch(() => undefined))
  );
}

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}

async function readPins(output: string): Promise<BoxPins> {
  try {
    const parsed = JSON.parse(
      (await readFile(path.join(output, 'pins.json'), 'utf8')).replace(
        /^\uFEFF/,
        ''
      )
    ) as BoxPins;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      isArraySafe(parsed) ||
      !hasOwnSafe(parsed, 'version') ||
      parsed.version !== 1 ||
      !hasOwnSafe(parsed, 'scopes') ||
      !parsed.scopes ||
      typeof parsed.scopes !== 'object' ||
      isArraySafe(parsed.scopes)
    ) {
      return { version: 1, scopes: {}, skipped: [] };
    }
    const scopes = checkedPinnedScopes(parsed.scopes);
    const emptyDigests = checkedEmptyDigests(
      hasOwnSafe(parsed, 'emptyDigests') ? parsed.emptyDigests : undefined
    );
    const rawSkipped = hasOwnSafe(parsed, 'skipped')
      ? parsed.skipped
      : undefined;
    return {
      version: 1,
      scopes,
      skipped: isArraySafe(rawSkipped) ? rawSkipped : [],
      ...(Object.keys(emptyDigests).length > 0 ? { emptyDigests } : {}),
    };
  } catch {
    return { version: 1, scopes: {}, skipped: [] };
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(value: object, key: PropertyKey): boolean {
  try {
    return Object.prototype.hasOwnProperty.call(value, key);
  } catch {
    return false;
  }
}

function checkedPinnedScopes(
  value: BoxPins['scopes']
): Partial<Record<BoxScopeName, BoxPin>> {
  const scopes: Partial<Record<BoxScopeName, BoxPin>> = {};
  for (const name of SCOPE_NAMES) {
    if (!hasOwnSafe(value, name)) continue;
    const raw = value[name] as unknown;
    if (!raw || typeof raw !== 'object' || isArraySafe(raw)) continue;
    const record = raw as Record<string, unknown>;
    if (
      !hasOwnSafe(record, 'sha256') ||
      !hasOwnSafe(record, 'stateRoot') ||
      !hasOwnSafe(record, 'builtAt') ||
      !hasOwnSafe(record, 'sourceDigest') ||
      typeof record.sha256 !== 'string' ||
      typeof record.stateRoot !== 'string' ||
      typeof record.builtAt !== 'string' ||
      typeof record.sourceDigest !== 'string'
    ) {
      continue;
    }
    scopes[name] = {
      sha256: record.sha256,
      stateRoot: record.stateRoot,
      builtAt: record.builtAt,
      sourceDigest: record.sourceDigest,
    };
  }
  return scopes;
}

function checkedEmptyDigests(
  value: BoxPins['emptyDigests']
): Partial<Record<BoxScopeName, string>> {
  if (!value || typeof value !== 'object' || isArraySafe(value)) return {};
  const digests: Partial<Record<BoxScopeName, string>> = {};
  for (const name of SCOPE_NAMES) {
    if (!hasOwnSafe(value, name)) continue;
    const digest = value[name];
    if (typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)) {
      digests[name] = digest;
    }
  }
  return digests;
}

async function pinMatches(
  output: string,
  scope: BoxScopeName,
  pin: BoxPin
): Promise<boolean> {
  try {
    const bytes = await readFile(path.join(output, `${scope}.v5`));
    return sha256(bytes) === pin.sha256;
  } catch {
    return false;
  }
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function readScopeDigest(
  config: BoxConfig,
  name: BoxScopeName,
  pin: BoxPin | undefined,
  emptyDigest: string | undefined
): Promise<{ stale: boolean; sourceDigest: string | null; blocked: boolean }> {
  const digest = await digestScopeSources({
    scope: name,
    roots: config.scopes[name].roots,
    grokHome: config.grokHome,
  });
  if (digest.blocked) {
    return { stale: true, sourceDigest: null, blocked: true };
  }
  // A recorded empty fingerprint already covers a missing root, so compare
  // against it. Without one, a missing root alone does not mark the scope.
  const unchangedEmpty =
    !pin && emptyDigest !== undefined && digest.sourceDigest === emptyDigest;
  const stale = pin
    ? digest.sourceDigest === null || digest.sourceDigest !== pin.sourceDigest
    : !unchangedEmpty &&
      digest.sourceDigest !== null &&
      (emptyDigest !== undefined || !digest.missingRoot);
  return {
    stale,
    sourceDigest: digest.sourceDigest,
    blocked: false,
  };
}

async function changedScopes(config: BoxConfig): Promise<BoxScopeName[]> {
  const pins = await readPins(config.output);
  const changed: BoxScopeName[] = [];
  for (const name of SCOPE_NAMES) {
    const digest = await readScopeDigest(
      config,
      name,
      pins.scopes[name],
      pins.emptyDigests?.[name]
    );
    if (digest.blocked || digest.stale) changed.push(name);
  }
  return changed;
}

type StoredAutoRebuild = {
  version: 1;
  at: string;
  ok: boolean;
  reason?: string;
};

function autoRebuildPath(output: string): string {
  return path.join(output, 'auto-rebuild.json');
}

async function readAutoRebuild(output: string): Promise<BoxAutoRebuild | null> {
  try {
    const parsed = JSON.parse(
      (await readFile(autoRebuildPath(output), 'utf8')).replace(/^\uFEFF/, '')
    ) as StoredAutoRebuild;
    if (
      !parsed ||
      parsed.version !== 1 ||
      typeof parsed.at !== 'string' ||
      typeof parsed.ok !== 'boolean'
    ) {
      return null;
    }
    return parsed.reason
      ? { at: parsed.at, ok: parsed.ok, reason: parsed.reason }
      : { at: parsed.at, ok: parsed.ok };
  } catch {
    return null;
  }
}

async function assertOutputDirNotSymlink(output: string): Promise<void> {
  try {
    const info = await lstat(output);
    if (info.isSymbolicLink()) {
      throw new BoxError(
        'BOX_CONFIG',
        'Refusing to write auto-rebuild.json into a symbolic link directory.'
      );
    }
    if (!info.isDirectory()) {
      throw new BoxError('BOX_CONFIG', 'Box output path is not a directory.');
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    if (!isEnoent(error)) throw error;
  }
}

async function assertAutoRebuildTargetSafe(target: string): Promise<void> {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink()) {
      throw new BoxError(
        'BOX_CONFIG',
        'Refusing to write auto-rebuild.json through a symbolic link.'
      );
    }
    if (!info.isFile()) {
      throw new BoxError(
        'BOX_CONFIG',
        'auto-rebuild.json path is not a regular file.'
      );
    }
  } catch (error) {
    if (error instanceof BoxError) throw error;
    if (!isEnoent(error)) throw error;
  }
}

async function writeAutoRebuild(
  output: string,
  record: StoredAutoRebuild
): Promise<void> {
  await assertOutputDirNotSymlink(output);
  await mkdir(output, { recursive: true, mode: 0o700 });
  await assertOutputDirNotSymlink(output);
  const target = autoRebuildPath(output);
  await assertAutoRebuildTargetSafe(target);
  const body: StoredAutoRebuild = record.reason
    ? record
    : { version: 1, at: record.at, ok: record.ok };
  const payload = `${JSON.stringify(body, null, 2)}\n`;
  const temp = path.join(
    output,
    `.auto-rebuild.${process.pid}.${randomBytes(8).toString('hex')}.tmp`
  );
  await writeFile(temp, payload, { mode: 0o600, flag: 'wx' });
  try {
    await assertAutoRebuildTargetSafe(target);
    await rename(temp, target);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

function withinAutoRebuildInterval(record: BoxAutoRebuild, now: Date): boolean {
  const at = Date.parse(record.at);
  if (!Number.isFinite(at)) return false;
  const delta = now.getTime() - at;
  return delta >= 0 && delta < AUTO_REBUILD_INTERVAL_MS;
}

function rebuildReason(error: unknown): string {
  let message = 'rebuild failed';
  try {
    if (error instanceof Error && typeof error.message === 'string') {
      message = error.message;
    }
  } catch {
    message = 'rebuild failed';
  }
  const flat = message.replace(/\s+/g, ' ').trim() || 'rebuild failed';
  if (flat.length <= 180) return flat;
  const end = (flat.codePointAt(176) ?? 0) > 0xffff ? 176 : 177;
  return `${flat.slice(0, end)}...`;
}
