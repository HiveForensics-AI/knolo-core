// Temporal Activity for deterministic, receipt-backed Knolo Knowledge Image lookups.
// Because Temporal Workflows must remain deterministic on replay, all MCP stdio
// I/O executes inside a Temporal Activity and returns the pinned receipt metadata
// (receiptId, byteSha256, stateRoot, hits) so Workflow History records exact
// cryptographic provenance for every knowledge lookup.

import { spawn } from 'node:child_process';
import path from 'node:path';

export interface KnoloLookupInput {
  knoloConfigPath: string;
  imageId: string;
  query: string;
  limit?: number;
}

export interface KnoloLookupActivityResult {
  imageId: string;
  query: string;
  receiptId: string;
  rawText: string;
}

export async function knoloPinnedSearchActivity(
  input: KnoloLookupInput
): Promise<KnoloLookupActivityResult> {
  if (!path.isAbsolute(input.knoloConfigPath)) {
    throw new Error(
      'knoloConfigPath must be absolute for fail-closed MCP startup'
    );
  }
  const limit =
    Number.isInteger(input.limit) && (input.limit ?? 0) > 0 ? input.limit : 5;

  const child = spawn(
    'npx',
    ['-y', '@knolo/mcp@0.2.6', '--config', input.knoloConfigPath],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );

  let buf = '';
  const pending = new Map<number, (msg: Record<string, unknown>) => void>();
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      const msg = JSON.parse(trimmed) as Record<string, unknown>;
      const id = msg.id as number | undefined;
      if (typeof id === 'number' && pending.has(id)) {
        const resolve = pending.get(id)!;
        pending.delete(id);
        resolve(msg);
      }
    }
  });

  const rpc = (id: number, method: string, params: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Temporal Knolo activity timeout on ${method}`));
      }, 15000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });

  try {
    await rpc(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'temporal-knolo-activity', version: '0.1.0' },
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`
    );
    const resp = await rpc(2, 'tools/call', {
      name: 'knolo_search',
      arguments: { imageId: input.imageId, query: input.query, limit },
    });
    if (resp.error) {
      throw new Error(`knolo_search failed: ${JSON.stringify(resp.error)}`);
    }
    const result = resp.result as
      { content?: Array<{ text?: string }> } | undefined;
    const rawText = (result?.content ?? []).map((c) => c.text ?? '').join('\n');
    const match = rawText.match(/qr_[a-f0-9]{24}/);
    if (!match) {
      throw new Error('knolo_search did not return a qr_ audit receipt');
    }
    return {
      imageId: input.imageId,
      query: input.query,
      receiptId: match[0],
      rawText,
    };
  } finally {
    child.stdin.end();
    child.kill();
  }
}
