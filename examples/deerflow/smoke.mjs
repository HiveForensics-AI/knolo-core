import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

function parseToolPayload(toolResult) {
  assert.notEqual(
    toolResult.isError,
    true,
    `Tool returned error: ${JSON.stringify(toolResult)}`
  );
  if (toolResult.structuredContent) {
    return toolResult.structuredContent;
  }
  const textBlock = (toolResult.content || []).find((c) => c.type === 'text');
  assert.ok(textBlock?.text, 'Expected structuredContent or text JSON block');
  return JSON.parse(textBlock.text);
}

test('DeerFlow extensions_config.example.json and knolo-mcp.example.json validate cleanly', () => {
  const extCfg = JSON.parse(
    readFileSync(path.join(here, 'extensions_config.example.json'), 'utf8')
  );
  assert.ok(Array.isArray(extCfg.middlewares));
  assert.ok(Array.isArray(extCfg.mcpInterceptors));
  assert.equal(typeof extCfg.skills, 'object');

  const knolo = extCfg.mcpServers?.knolo;
  assert.ok(knolo, 'mcpServers.knolo must exist');
  assert.equal(knolo.enabled, true);
  assert.equal(knolo.type, 'stdio');
  assert.equal(knolo.command, 'npx');
  assert.ok(Array.isArray(knolo.args));
  assert.equal(knolo.args[0], '-y');
  assert.match(knolo.args[1], /^@knolo\/mcp@\d+\.\d+\.\d+$/);
  assert.equal(knolo.args[2], '--config');
  assert.ok(path.isAbsolute(knolo.args[3]) || knolo.args[3].startsWith('/'));

  const mountCfg = JSON.parse(
    readFileSync(path.join(here, 'knolo-mcp.example.json'), 'utf8')
  );
  assert.equal(mountCfg.agentId, 'deerflow');
  assert.ok(Array.isArray(mountCfg.mounts) && mountCfg.mounts.length === 1);
  assert.ok(mountCfg.mounts[0].agents.includes('deerflow'));
  assert.match(mountCfg.mounts[0].sha256, /^[0-9a-f]{64}$/);
  assert.match(mountCfg.mounts[0].stateRoot, /^[0-9a-f]{64}$/);
});

test('DeerFlow @knolo/mcp stdio smoke test succeeds offline against a fixture V5 image', async () => {
  assert.ok(
    existsSync(mcpBin),
    `Missing MCP binary at ${mcpBin}. Run npm run build --workspace @knolo/mcp first.`
  );

  const workDir = await mkdtemp(path.join(tmpdir(), 'knolo-deerflow-'));
  let child;
  try {
    const encoder = new TextEncoder();
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
      ],
    };

    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Annual enterprise refunds are available within 30 days.'
          ),
          meta: { namespace: 'support' },
        },
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'DeerFlow subagents verify Knowledge Image digests before citing receipts.'
          ),
          meta: { namespace: 'research' },
        },
      ],
    });

    const imagePath = path.join(workDir, 'knowledge.v5');
    const policyPath = path.join(workDir, 'policy.json');
    const auditDir = path.join(workDir, 'audit');
    const configPath = path.join(workDir, 'knolo-mcp.json');
    const sha256 = createHash('sha256').update(image.bytes).digest('hex');

    await mkdir(auditDir, { recursive: true });
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: 'deerflow',
          auditDir,
          mounts: [
            {
              id: 'research-pack',
              path: imagePath,
              sha256,
              stateRoot: image.stateRoot,
              policyPath,
              agents: ['deerflow'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );

    child = spawn(process.execPath, [mcpBin, '--config', configPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    const rl = readline.createInterface({
      input: child.stdout,
      crlfDelay: Infinity,
    });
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
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
      }
    });

    function request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(
            new Error(`Timed out waiting for ${method}. stderr=${stderr}`)
          );
        }, 15_000);
        pending.set(id, {
          resolve: (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          reject: (err) => {
            clearTimeout(timer);
            reject(err);
          },
        });
        child.stdin.write(
          `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
        );
      });
    }

    function notify(method, params = {}) {
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
      );
    }

    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'deerflow-knolo-smoke', version: '1.0.0' },
    });
    notify('notifications/initialized');

    const listed = await request('tools/list');
    const toolNames = (listed.tools || []).map((t) => t.name).sort();
    for (const required of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(required), `Missing tool: ${required}`);
    }

    const statusPayload = parseToolPayload(
      await request('tools/call', { name: 'knolo_status', arguments: {} })
    );
    assert.equal(statusPayload.mounts?.[0]?.imageId, 'research-pack');
    assert.equal(statusPayload.mounts?.[0]?.stateRoot, image.stateRoot);

    const searchPayload = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_search',
        arguments: { query: 'enterprise refunds', limit: 4 },
      })
    );
    const firstHit = searchPayload.hits?.[0];
    assert.ok(firstHit, 'Expected at least one search hit');
    assert.match(firstHit.excerpt, /Annual enterprise refunds/);
    assert.match(firstHit.receiptId, /^qr_/);

    const getPayload = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_get',
        arguments: {
          imageId: firstHit.imageId,
          objectId: firstHit.objectId,
          stateRoot: firstHit.stateRoot,
        },
      })
    );
    assert.match(
      getPayload.text || getPayload.content || '',
      /Annual enterprise refunds/
    );

    const verifyPayload = parseToolPayload(
      await request('tools/call', {
        name: 'knolo_verify',
        arguments: { imageId: 'research-pack' },
      })
    );
    assert.equal(verifyPayload.results?.[0]?.imageId, 'research-pack');
    assert.equal(verifyPayload.results?.[0]?.stateRoot, image.stateRoot);
    assert.equal(verifyPayload.results?.[0]?.valid, true);
  } finally {
    if (child && !child.killed) {
      child.stdin.end();
      child.kill();
    }
    await rm(workDir, { recursive: true, force: true });
  }
});
