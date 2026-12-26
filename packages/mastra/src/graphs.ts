import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { open } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import type { KnoloMastraConfig } from './config.js';

const READ_CHUNK_BYTES = 65_536;
const OPEN_NONBLOCK_RDONLY =
  fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

export async function pinConfiguredGraphs(
  config: KnoloMastraConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId
): Promise<Map<string, PinnedKarGraph>> {
  const pinned = new Map<string, PinnedKarGraph>();
  for (const mount of config.mounts) {
    if (!mount.kar || !mount.agents.includes(agentId)) continue;
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    let bytes: Uint8Array;
    try {
      const handle = await open(mount.kar.graphPath, OPEN_NONBLOCK_RDONLY);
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
        const chunks: Uint8Array[] = [];
        let total = 0;
        for (;;) {
          const want = Math.min(
            READ_CHUNK_BYTES,
            config.maxImageBytes - total + 1
          );
          const buf = Buffer.allocUnsafe(want);
          const { bytesRead } = await handle.read(buf, 0, want, null);
          if (bytesRead === 0) break;
          total += bytesRead;
          if (total > config.maxImageBytes) {
            throw new KnoloPluginError(
              'IMAGE_INVALID',
              `KAR graph for ${mount.id} exceeds maxImageBytes (${config.maxImageBytes}).`
            );
          }
          chunks.push(buf.subarray(0, bytesRead));
        }
        bytes = new Uint8Array(total);
        let offset = 0;
        for (const part of chunks) {
          bytes.set(part, offset);
          offset += part.byteLength;
        }
      } finally {
        await handle.close().catch(() => {});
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
