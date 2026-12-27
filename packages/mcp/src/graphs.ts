import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloMcpConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

const SHA256_HEX = /^[0-9a-f]{64}$/;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const DATE_GET_TIME = Date.prototype.getTime;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_OBJ: object = {};
const NOOP = (): void => {};

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    Reflect.apply(DATE_GET_TIME, value, []);
    return true;
  } catch {
    // not a Date
  }
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (isArraySafe(value)) return false;
    if (value instanceof Error || value instanceof Date) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  try {
    return Reflect.apply(HAS_OWN, record, [key]) ? record[key] : undefined;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `MCP graph configuration field "${key}" could not be read.`
    );
  }
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (isArraySafe(current)) {
        const len = current.length;
        for (let i = 0; i < len; i += 1) {
          if (Reflect.apply(HAS_OWN, current, [i])) stack.push(current[i]);
        }
        continue;
      }
      if (Reflect.apply(HAS_OWN, current, ['__proto__'])) return true;
      for (const key of Object.keys(current)) {
        stack.push((current as Record<string, unknown>)[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

export async function pinConfiguredGraphs(
  config: KnoloMcpConfig,
  service: KnoloOpenClawService,
  agentId?: string
): Promise<Map<string, PinnedKarGraph>> {
  if (!isPlainRecord(config)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'MCP config must be a plain object.'
    );
  }
  const mounts = ownField(config, 'mounts');
  if (!isArraySafe(mounts)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'MCP config mounts must be an array.'
    );
  }
  let validService = false;
  try {
    validService = Boolean(
      service &&
      typeof service === 'object' &&
      !isArraySafe(service) &&
      typeof service.readAuthorizedMount === 'function'
    );
  } catch {
    validService = false;
  }
  if (!validService) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'service must provide readAuthorizedMount.'
    );
  }
  const resolvedAgentId =
    agentId !== undefined ? agentId : ownField(config, 'agentId');
  if (
    typeof resolvedAgentId !== 'string' ||
    resolvedAgentId.trim().length === 0 ||
    resolvedAgentId.includes('\0')
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'agentId must be a non-empty NUL-free string.'
    );
  }

  let mountCount = 0;
  try {
    mountCount = mounts.length;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'MCP config mounts could not be read.'
    );
  }

  const activeMounts: Array<{
    mountId: string;
    graphPath: string;
    expectedSha256: string;
  }> = [];
  const seenMountIds = new Set<string>();
  for (let i = 0; i < mountCount; i += 1) {
    let hasIndex = false;
    let mount: unknown;
    try {
      hasIndex = Reflect.apply(HAS_OWN, mounts, [i]);
      if (hasIndex) {
        mount = mounts[i];
      }
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'MCP config mounts could not be read.'
      );
    }
    if (!hasIndex) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'MCP config mounts must not be sparse.'
      );
    }
    if (!isPlainRecord(mount)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Each MCP mount config must be a plain object.'
      );
    }
    const kar = ownField(mount, 'kar');
    const agents = ownField(mount, 'agents');
    if (kar === undefined) {
      continue;
    }
    if (!isArraySafe(agents)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Mount agents must be an array.'
      );
    }
    let agentAllowed = false;
    try {
      agentAllowed = agents.includes(resolvedAgentId);
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Mount agents could not be read.'
      );
    }
    if (!agentAllowed) {
      continue;
    }
    const mountId = ownField(mount, 'id');
    if (typeof mountId !== 'string' || mountId.trim().length === 0) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Mount id must be a non-empty string.'
      );
    }
    if (seenMountIds.has(mountId)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Duplicate KAR graph mount id "${mountId}".`
      );
    }
    seenMountIds.add(mountId);
    if (!isPlainRecord(kar)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR config for ${mountId} must be a plain object.`
      );
    }
    const graphPath = ownField(kar, 'graphPath');
    const expectedSha256 = ownField(kar, 'graphSha256');
    if (
      typeof graphPath !== 'string' ||
      graphPath.trim().length === 0 ||
      graphPath.includes('\0')
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graphPath for ${mountId} must be a non-empty NUL-free path.`
      );
    }
    if (
      typeof expectedSha256 !== 'string' ||
      !SHA256_HEX.test(expectedSha256)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graphSha256 for ${mountId} must be 64 lowercase hex characters.`
      );
    }
    activeMounts.push({ mountId, graphPath, expectedSha256 });
  }

  const pinned = new Map<string, PinnedKarGraph>();
  for (const { mountId, graphPath, expectedSha256 } of activeMounts) {
    let authorized: ReturnType<KnoloOpenClawService['readAuthorizedMount']>;
    try {
      authorized = service.readAuthorizedMount(mountId, {
        agentId: resolvedAgentId,
      });
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read authorized mount ${mountId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
    if (!authorized || typeof authorized !== 'object') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read authorized mount ${mountId}.`
      );
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(graphPath));
    } catch (error) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mountId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
    const graphSha256 = createHash('sha256').update(bytes).digest('hex');
    if (graphSha256 !== expectedSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} does not match its SHA-256 pin.`
      );
    }
    let graph: unknown;
    try {
      graph = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not valid JSON.`
      );
    }
    if (!isPlainRecord(graph) || hasOwnProtoKey(graph)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must be a plain JSON object without __proto__ keys.`
      );
    }
    try {
      const session = createKarSession({ image: authorized.image, graph });
      pinned.set(mountId, { mountId, graph, graphSha256, session });
    } catch (error) {
      const detail =
        error instanceof KarError || error instanceof Error
          ? error.message
          : 'KAR graph is not bound.';
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
