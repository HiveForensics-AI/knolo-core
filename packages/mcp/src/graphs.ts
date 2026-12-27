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

type GraphFile = { bytes: Uint8Array; graphSha256: string };

async function readGraphFile(
  path: string,
  mountId: string
): Promise<GraphFile> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(path));
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Could not read KAR graph for ${mountId}: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  }
  return {
    bytes,
    graphSha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

export async function pinConfiguredGraphs(
  config: KnoloMcpConfig,
  service: KnoloOpenClawService,
  agentId = config.agentId
): Promise<Map<string, PinnedKarGraph>> {
  // Release the file snapshot at its last visible alias.
  const lastMount = new Map<string, string>();
  const visible = [];
  for (const { id, kar, agents } of config.mounts) {
    if (!kar || !agents.includes(agentId)) continue;
    lastMount.set(kar.graphPath, id);
    visible.push({ id, kar });
  }

  const shared = new Map<string, GraphFile>();
  const pinned = new Map<string, PinnedKarGraph>();
  for (const mount of visible) {
    const authorized = service.readAuthorizedMount(mount.id, { agentId });
    const { graphPath } = mount.kar;
    const file =
      shared.get(graphPath) ?? (await readGraphFile(graphPath, mount.id));
    if (lastMount.get(graphPath) === mount.id) shared.delete(graphPath);
    else shared.set(graphPath, file);

    const { bytes, graphSha256 } = file;
    if (graphSha256 !== mount.kar.graphSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mount.id} does not match its SHA-256 pin.`
      );
    }
    let graph: unknown;
    try {
      graph = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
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
