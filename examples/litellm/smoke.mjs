import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloLiteLLMBridge } from './bridge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

function runSync(bin, args, env = process.env) {
  const res = spawnSync(process.execPath, [bin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env,
  });
  assert.equal(
    res.status,
    0,
    `${path.basename(bin)} ${args.join(' ')} failed: ${res.stderr || res.stdout}`
  );
  return res.stdout;
}

test('LiteLLM bridge exposes OpenAI function tools over @knolo/mcp and replays redacted receipts offline', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-litellm-smoke-'));
  let bridge;
  try {
    const homeDir = path.join(tmp, 'home');
    const skillsDir = path.join(tmp, 'skills', 'gateway-routing');
    const managedDir = path.join(tmp, 'managed');
    const exportDir = path.join(tmp, 'exported');
    const auditDir = path.join(tmp, 'audit');
    mkdirSync(skillsDir, { recursive: true });
    mkdirSync(managedDir, { recursive: true });
    mkdirSync(exportDir, { recursive: true });
    mkdirSync(auditDir, { recursive: true });

    writeFileSync(
      path.join(skillsDir, 'SKILL.md'),
      [
        '# LiteLLM Fail-Closed Routing Policy',
        '',
        'Fallback routes must pin exact model digests and reject unverified tool outputs.',
        'Every grounded response cites its Knolo stateRoot and redacted receipt bundle.',
        '',
      ].join('\n')
    );

    const boxConfig = path.join(tmp, 'box.config.json');
    const boxEnv = { ...process.env, HOME: homeDir, USERPROFILE: homeDir };
    runSync(
      boxBin,
      [
        'init',
        '--config',
        boxConfig,
        '--skills',
        path.join(tmp, 'skills'),
        '--managed-skills',
        managedDir,
        '--agent',
        'litellm-publisher',
        '--force',
      ],
      boxEnv
    );
    runSync(boxBin, ['build', '--config', boxConfig], boxEnv);
    runSync(
      boxBin,
      [
        'export',
        '--config',
        boxConfig,
        '--out',
        exportDir,
        '--license',
        'Apache-2.0',
      ],
      boxEnv
    );

    const pins = JSON.parse(
      readFileSync(path.join(homeDir, '.knolo/box/pins.json'), 'utf8')
    );
    const policyPath = path.join(homeDir, '.knolo/box/policy.json');
    const imagePath = path.join(exportDir, 'skills.v5');
    const pin = pins.scopes.skills;

    const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
    writeFileSync(
      mcpConfigPath,
      `${JSON.stringify(
        {
          agentId: 'litellm-gateway',
          auditDir,
          mounts: [
            {
              id: 'skills',
              path: imagePath,
              sha256: pin.sha256,
              stateRoot: pin.stateRoot,
              policyPath,
              agents: ['litellm-gateway'],
              principal: 'box:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );

    bridge = new KnoloLiteLLMBridge({ mcpBin, configPath: mcpConfigPath });
    await bridge.connect();

    const tools = await bridge.listLiteLLMTools();
    const names = tools.map((t) => t.function.name).sort();
    for (const expected of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(names.includes(expected), `expected tool ${expected}`);
    }
    for (const toolDef of tools) {
      assert.equal(toolDef.type, 'function');
      assert.equal(toolDef.function.parameters.type, 'object');
    }

    const statusTurn = await bridge.executeToolCall({
      id: 'call_status_1',
      type: 'function',
      function: { name: 'knolo_status', arguments: '{}' },
    });
    assert.equal(statusTurn.isError, false);
    assert.equal(statusTurn.toolMessage.role, 'tool');
    assert.equal(statusTurn.toolMessage.tool_call_id, 'call_status_1');

    const verifyTurn = await bridge.executeToolCall({
      id: 'call_verify_1',
      type: 'function',
      function: {
        name: 'knolo_verify',
        arguments: JSON.stringify({ imageId: 'skills' }),
      },
    });
    assert.equal(verifyTurn.isError, false);

    const searchTurn = await bridge.executeToolCall({
      id: 'call_search_1',
      type: 'function',
      function: {
        name: 'knolo_search',
        arguments: JSON.stringify({ query: 'Fail-Closed Routing', limit: 3 }),
      },
    });
    assert.equal(searchTurn.isError, false);
    const hit = searchTurn.payload.hits?.[0];
    assert.ok(hit, 'expected search hit');
    assert.match(hit.excerpt, /Fail-Closed Routing Policy/);
    assert.match(hit.receiptId, /^qr_/);

    const getTurn = await bridge.executeToolCall({
      id: 'call_get_1',
      type: 'function',
      function: {
        name: 'knolo_get',
        arguments: JSON.stringify({
          imageId: 'skills',
          objectId: hit.objectId,
          stateRoot: pin.stateRoot,
          start: 0,
          end: 120,
        }),
      },
    });
    assert.equal(getTurn.isError, false);

    const bundlePath = path.join(tmp, 'litellm-search.receipt.json');
    runSync(cliBin, [
      'receipt',
      'export',
      hit.receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--redact',
      '--out',
      bundlePath,
    ]);

    const verifyReport = JSON.parse(
      runSync(cliBin, ['receipt', 'verify', bundlePath, '--pack', imagePath])
    );
    assert.equal(verifyReport.ok, true);
    assert.equal(verifyReport.integrity, 'record-and-replay');
    assert.equal(verifyReport.redactedCaller, true);

    const citeReport = JSON.parse(
      runSync(cliBin, ['receipt', 'cite', bundlePath, '--pack', imagePath])
    );
    assert.equal(citeReport.version, 'knolo-verified-answer-v1');
    assert.equal(citeReport.pack.byteSha256, pin.sha256);
    assert.equal(citeReport.pack.stateRoot, pin.stateRoot);
  } finally {
    if (bridge) await bridge.close();
    rmSync(tmp, { recursive: true, force: true });
  }
});
