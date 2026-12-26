// Windmill TypeScript runnable script invoking a pinned @knolo/mcp@0.2.6 server over stdio.
// Intended to be invoked as a deterministic step in a Windmill Flow before an LLM step.

import { spawn } from 'node:child_process';
import path from 'node:path';

export async function main(
  knolo_config_path: string,
  image_id: string,
  query: string,
  limit = 5
): Promise<{ imageId: string; receiptId: string; output: string }> {
  if (!path.isAbsolute(knolo_config_path)) {
    throw new Error(
      'knolo_config_path must be an absolute path so @knolo/mcp fails closed'
    );
  }
  const child = spawn(
    'npx',
    ['-y', '@knolo/mcp@0.2.6', '--config', knolo_config_path],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );
  let buf = '';
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Windmill Knolo MCP script timed out'));
    }, 15000);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        const msg = JSON.parse(trimmed) as {
          id?: number;
          error?: unknown;
          result?: { content?: Array<{ text?: string }> };
        };
        if (msg.id === 2) {
          clearTimeout(timer);
          child.stdin.end();
          child.kill();
          if (msg.error) {
            reject(new Error(JSON.stringify(msg.error)));
            return;
          }
          const output = (msg.result?.content ?? [])
            .map((c) => c.text ?? '')
            .join('\n');
          const match = output.match(/qr_[a-f0-9]{24}/);
          if (!match) {
            reject(
              new Error('Missing qr_ receipt id in knolo_search response')
            );
            return;
          }
          resolve({ imageId: image_id, receiptId: match[0], output });
        }
      }
    });

    const send = (p: Record<string, unknown>) =>
      child.stdin.write(`${JSON.stringify(p)}\n`);
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'windmill-knolo-step', version: '0.1.0' },
      },
    });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageId: image_id, query, limit },
      },
    });
  });
}
