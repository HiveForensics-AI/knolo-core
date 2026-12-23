import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloAiSdkConfig } from './config.js';

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

async function readBoundedHandle(
  handle: FileHandle,
  maxBytes: number,
  mountId: string
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const chunkSize = Math.min(65536, maxBytes - total + 1);
    const buf = Buffer.allocUnsafe(chunkSize);
    const { bytesRead } = await handle.read(buf, 0, chunkSize, null);
    if (bytesRead === 0) break;
    total += bytesRead;
    if (total > maxBytes) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds maxImageBytes (${maxBytes}).`
      );
    }
    const copy = new Uint8Array(bytesRead);
    copy.set(buf.subarray(0, bytesRead));
    chunks.push(copy);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function pinConfiguredGraphs(
  config: KnoloAiSdkConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId
): Promise<Map<string, PinnedKarGraph>> {
  const pinned = new Map<string, PinnedKarGraph>();
  for (const mount of config.mounts) {
    if (!mount.kar || !mount.agents.includes(agentId)) continue;
    if (
      typeof config.maxImageBytes !== 'number' ||
      !Number.isSafeInteger(config.maxImageBytes) ||
      config.maxImageBytes < 1
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'maxImageBytes must be a positive safe integer.'
      );
    }
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    let bytes: Uint8Array;
    try {
      const openFlags =
        (fsConstants.O_RDONLY ?? 0) | (fsConstants.O_NONBLOCK ?? 0);
      const handle = await open(mount.kar.graphPath, openFlags);
      try {
        const metadata = await handle.stat({ bigint: true });
        if (!metadata.isFile()) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mount.id} is not a regular file.`
          );
        }
        if (metadata.size > BigInt(config.maxImageBytes)) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `KAR graph for ${mount.id} exceeds maxImageBytes (${config.maxImageBytes}).`
          );
        }
        bytes = await readBoundedHandle(handle, config.maxImageBytes, mount.id);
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
    if (bytes.byteLength > config.maxImageBytes) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} exceeds maxImageBytes (${config.maxImageBytes}).`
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
