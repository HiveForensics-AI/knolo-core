import { assertCallToolResult } from '@mcpjam/sdk';

export async function call(manager, server, tool, args = {}) {
  const response = assertCallToolResult(
    await manager.executeTool(server, tool, args)
  );
  if (response.isError || !response.structuredContent) {
    throw new Error(`${tool} failed or returned no structured result`);
  }
  return response.structuredContent;
}

// A valid image can still reflect yesterday's source files. Never interpret
// absent freshness metadata as a clean bill of health.
export function assess(status, verification) {
  if (
    !status?.imageId ||
    status.status !== 'ready' ||
    verification?.valid !== true
  ) {
    return 'unavailable';
  }
  if (
    !status.stateRoot ||
    status.stateRoot !== verification.stateRoot ||
    status.imageId !== verification.imageId
  )
    return 'changed';
  if (status.stale === true || verification.stale === true) return 'stale';
  if (status.stale !== false || verification.stale !== false) return 'unknown';
  return 'current';
}

// The caller owns the MCPJam connection. Return the evidence only after the
// search, read and freshness observations agree on one image.
export async function lookup(manager, server, imageId, query) {
  const invoke = (name, args) => call(manager, server, name, args);
  const { mounts } = await invoke('knolo_status');
  const mount = mounts.find((item) => item.imageId === imageId);
  if (!mount) return { decision: 'unavailable' };

  async function verify() {
    const { results } = await invoke('knolo_verify', { imageId });
    return assess(
      mount,
      results.find((item) => item.imageId === imageId)
    );
  }

  const before = await verify();
  if (before !== 'current') return { decision: before };

  const { hits } = await invoke('knolo_search', {
    query,
    imageIds: [imageId],
    limit: 1,
  });
  const hit = hits[0];
  if (!hit) return { decision: 'no-hit' };
  const { stateRoot, objectId, receiptId } = hit;
  if (hit.imageId !== imageId || stateRoot !== mount.stateRoot) {
    return { decision: 'changed' };
  }
  if (!objectId || !receiptId) throw new Error('Incomplete search result');
  const read = await invoke('knolo_get', { imageId, objectId, stateRoot });
  if (
    read.imageId !== imageId ||
    read.stateRoot !== stateRoot ||
    read.objectId !== objectId
  )
    return { decision: 'changed' };

  if (typeof read.content !== 'string')
    throw new Error('Expected a text passage');
  const after = await verify();
  if (after !== 'current') return { decision: after };
  return { decision: 'current', content: read.content, stateRoot, receiptId };
}
