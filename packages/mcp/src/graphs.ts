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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function ownField(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i += 1) {
        if (Object.hasOwn(current, i)) stack.push(current[i]);
      }
      continue;
    }
    if (Object.hasOwn(current, '__proto__')) return true;
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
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
  if (!Array.isArray(mounts)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'MCP config mounts must be an array.'
    );
  }
  if (
    !service ||
    typeof service !== 'object' ||
    typeof service.readAuthorizedMount !== 'function'
  ) {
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

  const activeMounts: Array<{
    mountId: string;
    graphPath: string;
    expectedSha256: string;
  }> = [];
  const seenMountIds = new Set<string>();
  for (let i = 0; i < mounts.length; i += 1) {
    if (!Object.hasOwn(mounts, i)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'MCP config mounts must not be sparse.'
      );
    }
    const mount = mounts[i];
    if (!isPlainRecord(mount)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Each MCP mount config must be a plain object.'
      );
    }
    const kar = ownField(mount, 'kar');
    const agents = ownField(mount, 'agents');
    if (!kar || !Array.isArray(agents) || !agents.includes(resolvedAgentId)) {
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
    const authorized = service.readAuthorizedMount(mountId, {
      agentId: resolvedAgentId,
    });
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
