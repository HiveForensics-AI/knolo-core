import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const smokePath = path.join(here, 'smoke.mjs');

async function verifySmoke(name, prefix) {
  const before = new Set(readdirSync(tmpdir()).filter((f) => f.startsWith(prefix)));
  const src = await (await import('node:fs/promises')).readFile(smokePath, 'utf8');
  assert.equal(src.includes("'/tmp/"), false, `${name} must not hardcode /tmp/`);
  assert.equal(src.includes('tmpdir()'), true, `${name} must use os.tmpdir()`);

  const child = spawn(process.execPath, [smokePath], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let nextId = 1;
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
      else entry.resolve(msg.result);
    }
  });
  const req = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const t = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}`));
      }, 15000);
      pending.set(id, {
        resolve: (v) => {
          clearTimeout(t);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(t);
          reject(e);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  try {
    await req('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: `${name}-smoke-test`, version: '1.0.0' },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const list = await req('tools/list');
    const names = (list.tools || []).map((t) => t.name);
    for (const expected of ['knolo_search', 'knolo_get', 'knolo_verify', 'knolo_status']) {
      assert.ok(names.includes(expected), `Missing tool ${expected} in ${names.join(', ')}`);
    }
  } finally {
    rl.close();
    child.stdin.end();
    await exited;
  }
  const after = readdirSync(tmpdir()).filter((f) => f.startsWith(prefix) && !before.has(f));
  assert.deepEqual(after, [], `${name} left temporary directory behind: ${after.join(', ')}`);
}

test('anythingllm smoke uses os.tmpdir(), lists read-only tools, and cleans up', async () => {
  await verifySmoke('anythingllm', 'knolo-audit-anythingllm-');
});
