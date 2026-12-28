import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloMastraConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

const READ_CHUNK_BYTES = 64 * 1024;
const OPEN_READ_FLAGS = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !Array.isArray(value);
  } catch {
    return false;
  }
}

function isArraySafe(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

async function readBoundedFile(
  handle: FileHandle,
  maxBytes: number,
  mountId: string
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const remaining = maxBytes - total;
    const chunkSize = Math.min(READ_CHUNK_BYTES, remaining + 1);
    const buffer = Buffer.allocUnsafe(chunkSize);
    const { bytesRead } = await handle.read(buffer, 0, chunkSize, null);
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > maxBytes) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds maxImageBytes (${maxBytes}).`
      );
    }
    const copy = new Uint8Array(bytesRead);
    copy.set(buffer.subarray(0, bytesRead));
    chunks.push(copy);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function pinConfiguredGraphs(
  config: KnoloMastraConfig,
  service: KnoloOpenClawService,
  agentId?: string
): Promise<Map<string, PinnedKarGraph>> {
  if (!isRecord(config) || !isArraySafe(config.mounts)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo Mastra config must provide a mounts array.'
    );
  }
  const maxImageBytes = config.maxImageBytes;
  if (
    typeof maxImageBytes !== 'number' ||
    !Number.isSafeInteger(maxImageBytes) ||
    maxImageBytes < 1
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo Mastra config maxImageBytes must be a positive safe integer.'
    );
  }
  const resolvedAgentId = agentId === undefined ? config.agentId : agentId;
  if (typeof resolvedAgentId !== 'string' || !resolvedAgentId.trim()) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo Mastra agentId must be a non-empty string.'
    );
  }
  if (!service || typeof service.readAuthorizedMount !== 'function') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo Mastra service must provide readAuthorizedMount.'
    );
  }
  const pinned = new Map<string, PinnedKarGraph>();
  for (let i = 0; i < config.mounts.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(config.mounts, i)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo Mastra config mounts must not be sparse.'
      );
    }
    const mount = config.mounts[i];
    if (!isRecord(mount) || !isArraySafe(mount.agents)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo Mastra mount entry is invalid.'
      );
    }
    if (!mount.kar || !mount.agents.includes(resolvedAgentId)) continue;
    if (typeof mount.id !== 'string' || !mount.id.trim()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo Mastra mount id must be a non-empty string.'
      );
    }
    if (
      !isRecord(mount.kar) ||
      typeof mount.kar.graphPath !== 'string' ||
      !mount.kar.graphPath.trim() ||
      mount.kar.graphPath.includes('\0')
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph path for ${mount.id} is invalid.`
      );
    }
    const authorized = service.readAuthorizedMount(mount.id, {
      agentId: resolvedAgentId,
    });
    let bytes: Uint8Array;
    try {
      const handle = await open(mount.kar.graphPath, OPEN_READ_FLAGS);
      try {
        const metadata = await handle.stat({ bigint: true });
        if (!metadata.isFile()) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mount.id} is not a regular file.`
          );
        }
        if (metadata.size > BigInt(maxImageBytes)) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mount.id} exceeds maxImageBytes (${maxImageBytes}).`
          );
        }
        bytes = await readBoundedFile(handle, maxImageBytes, mount.id);
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Could not read KAR graph for ${mount.id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`
      );
    }
    const graphSha256 = createHash('sha256').update(bytes).digest('hex');
    if (graphSha256 !== mount.kar.graphSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} does not match its SHA-256 pin.`
      );
    }
    let graph: unknown;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      graph = JSON.parse(text) as unknown;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not valid JSON.`
      );
    }
    try {
      const session = createKarSession({ image: authorized.image, graph });
      pinned.set(mount.id, {
        mountId: mount.id,
        graph,
        graphSha256,
        session,
      });
    } catch (error) {
      const detail =
        error instanceof KarError || error instanceof Error
          ? error.message
          : 'KAR graph is not bound.';
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not bound to the pinned image: ${detail}`
      );
    }
  }
  return pinned;
}
