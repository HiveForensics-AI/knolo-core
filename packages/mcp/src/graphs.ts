import { createHash } from 'node:crypto';
import { createKarSession, KarError, type KarSession } from '@knolo/core/kar';
import { KnoloPluginError, type KnoloOpenClawService } from '@knolo/tools';
import { readBoundedRegularFile } from './bounded-read.js';
import type { KnoloMcpConfig } from './config.js';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export type PinnedKarGraph = {
  mountId: string;
  graph: unknown;
  graphSha256: string;
  session: KarSession;
};

export async function pinConfiguredGraphs(
  config: KnoloMcpConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId,
  maxGraphBytes = config.maxImageBytes
): Promise<Map<string, PinnedKarGraph>> {
  const pinned = new Map<string, PinnedKarGraph>();
  for (const mount of config.mounts) {
    if (!mount.kar || !mount.agents.includes(agentId)) continue;
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    let bytes: Uint8Array;
    try {
      bytes = await readBoundedRegularFile(mount.kar.graphPath, maxGraphBytes, {
        notRegularFileMessage: 'KAR graph must be a regular file',
        tooLargeMessage: `KAR graph must be no larger than ${maxGraphBytes} bytes`,
      });
    } catch (error) {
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
    let text: string;
    try {
      text = utf8Decoder.decode(bytes);
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} is not valid UTF-8.`
      );
    }
    let graph: unknown;
    try {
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
