import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import {
  DEFAULT_MAX_IMAGE_BYTES,
  KnoloPluginError,
  type KnoloOpenClawService,
} from '@knolo/tools';
import type { KnoloMcpConfig } from './config.js';

const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

export async function pinConfiguredGraphs(
  config: KnoloMcpConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId
): Promise<Map<string, PinnedKarGraph>> {
  const pinned = new Map<string, PinnedKarGraph>();
  for (const mount of config.mounts) {
    if (!mount.kar || !mount.agents.includes(agentId)) continue;
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    const maxBytes = config.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES;
    let bytes: Uint8Array;
    try {
      const info = await stat(mount.kar.graphPath);
      if (info.size > maxBytes) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph for ${mount.id} exceeds the maximum size limit (${maxBytes} bytes).`
        );
      }
      bytes = new Uint8Array(await readFile(mount.kar.graphPath));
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
      graph = JSON.parse(FATAL_UTF8_DECODER.decode(bytes)) as unknown;
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not valid UTF-8 JSON.`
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
