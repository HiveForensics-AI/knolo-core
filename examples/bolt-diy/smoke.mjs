// Offline smoke test for examples/bolt-diy/mcp_config.json.
// Validates the Bolt.diy stdio MCP config and docs, builds and exports a small
// synthetic Apache-2.0 skills pack with @knolo/box, mounts the copied image
// with @knolo/cli, checks fail-closed startup cases, exercises knolo_status,
// knolo_search, knolo_get, and knolo_verify over @knolo/mcp stdio, and replays
// the exported receipt offline.
// Usage: node examples/bolt-diy/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KNOLO_SEARCH_DESCRIPTION } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const publishedMcp = '@knolo/mcp@0.2.6';
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

const expectedToolDescriptions = {
  knolo_search: KNOLO_SEARCH_DESCRIPTION,
  knolo_get:
    'Read an authorized Knolo evidence object at the state root returned by search.',
  knolo_verify:
    'Verify the local bytes and V5 roots for approved Knolo Knowledge Images. A matching pin stays valid when sources are stale. builtAt and stale are set only when the mount records source roots.',
  knolo_status:
    'Show the caller-visible, verified Knolo Knowledge Image mounts. When a mount records source roots, the result includes builtAt and whether those sources are stale.',
};

async function readUtf8Fatal(filePath) {
  const bytes = await readFile(filePath);
  return utf8Decoder.decode(bytes);
}

function isPlainRecord(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function isolatedHome(homeDir) {
  const env = { ...process.env, HOME: homeDir, USERPROFILE: homeDir };
  for (const key of Object.keys(env)) {
    if (key.startsWith('KNOLO_') || key === 'GROK_HOME') {
      delete env[key];
    }
  }
  return env;
}

function runNode(scriptPath, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: repoRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

async function mustRun(label, scriptPath, args, env) {
  const result = await runNode(scriptPath, args, env);
  assert.equal(
    result.code,
    0,
    `${label} exited with ${result.code}:\n${result.stderr || result.stdout}`
  );
  return result;
}

function stopChild(child) {
  if (!child || child.exitCode !== null) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 2000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

test('bolt.diy mcp_config.json and docs match the stdio contract', async () => {
  const rawConfig = await readUtf8Fatal(path.join(here, 'mcp_config.json'));
  const parsed = JSON.parse(rawConfig);
  assert.equal(isPlainRecord(parsed), true, 'root config must be an object');
  assert.equal(
    isPlainRecord(parsed.mcpServers),
    true,
    'mcp_config.json must define mcpServers'
  );

  const server = parsed.mcpServers.knolo;
  assert.equal(
    isPlainRecord(server),
    true,
    'mcpServers.knolo must be a plain object'
  );
  assert.equal(server.type, 'stdio', 'Bolt.diy entry must declare type stdio');
  assert.equal(server.command, 'npx', 'Bolt.diy entry must invoke npx');
  assert.equal(
    server.url,
    undefined,
    'Bolt.diy rejects defining command and url together'
  );
  assert.equal(server.headers, undefined);
  assert.deepEqual(server.args, [
    '-y',
    publishedMcp,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
  assert.equal(path.posix.isAbsolute(server.args[3]), true);

  const encoded = JSON.stringify(parsed);
  assert.doesNotMatch(encoded, /https?:\/\//);
  assert.doesNotMatch(encoded, /"url"/);
  assert.doesNotMatch(encoded, /\bport\b/i);

  const readme = await readUtf8Fatal(path.join(here, 'README.md'));
  const integrationDoc = await readUtf8Fatal(
    path.join(repoRoot, 'docs/integrations/bolt-diy.md')
  );
  const bannedPhrases = [
    /skip (the )?pins?/i,
    /skip verification/i,
    /disable audit/i,
    /without (a )?pin/i,
    /--allow-private/i,
  ];

  for (const [label, text] of [
    ['examples/bolt-diy/README.md', readme],
    ['docs/integrations/bolt-diy.md', integrationDoc],
  ]) {
    assert.match(
      text,
      /@knolo\/mcp@0\.2\.6/,
      `${label} must pin ${publishedMcp}`
    );
    assert.match(
      text,
      /Settings -> MCP/,
      `${label} must name the Bolt.diy UI path`
    );
    assert.match(
      text,
      /MCPService/,
      `${label} must explain server-side MCPService`
    );
    assert.match(
      text,
      /WebContainer/,
      `${label} must note the WebContainer boundary`
    );
    assert.match(
      text,
      /A receipt is an integrity check\. It does not mean a claim is proven\./,
      `${label} must include the receipt boundary`
    );
    assert.doesNotMatch(text, /\u2014/, `${label} must not contain em-dashes`);
    for (const phrase of bannedPhrases) {
      assert.doesNotMatch(text, phrase, `${label} matched ${phrase}`);
    }
  }
});

test('bolt.diy stdio smoke builds a synthetic pack, serves four tools, and verifies receipts', async () => {
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-bolt-diy-smoke-')
  );
  const publisherHome = path.join(tmpRoot, 'publisher');
  const receiverHome = path.join(tmpRoot, 'receiver');
  const envPub = isolatedHome(publisherHome);
  const envRecv = isolatedHome(receiverHome);

  try {
    const skillDir = path.join(
      publisherHome,
      'skills',
      'webcontainer-port-binding'
    );
    const managedSkillsDir = path.join(publisherHome, 'managed-skills');
    await mkdir(skillDir, { recursive: true });
    await mkdir(managedSkillsDir, { recursive: true });

    await writeFile(
      path.join(skillDir, 'SKILL.md'),
      [
        '# WebContainer dev-server and env rules',
        '',
        'Bind preview dev servers inside Bolt.diy WebContainers to 0.0.0.0 on the configured port so the preview iframe can attach.',
        'Keep server-only credentials out of VITE_ client variables because Vite inlines VITE_ values into browser bundles.',
        '',
      ].join('\n'),
      'utf8'
    );

    const boxConfigPath = path.join(publisherHome, 'box.config.json');
    await mustRun(
      'knolo-box init',
      boxBin,
      [
        'init',
        '--config',
        boxConfigPath,
        '--skills',
        path.join(publisherHome, 'skills'),
        '--managed-skills',
        managedSkillsDir,
        '--agent',
        'publisher',
      ],
      envPub
    );

    await mustRun(
      'knolo-box build',
      boxBin,
      ['build', '--config', boxConfigPath],
      envPub
    );

    const pins = JSON.parse(
      await readUtf8Fatal(path.join(publisherHome, '.knolo/box/pins.json'))
    );
    assert.deepEqual(Object.keys(pins.scopes), ['skills']);
    assert.equal(pins.scopes.memory, undefined);
    assert.equal(pins.scopes.transcripts, undefined);
    const pin = pins.scopes.skills;

    const exportDir = path.join(publisherHome, 'export');
    const exportedRun = await mustRun(
      'knolo-box export',
      boxBin,
      [
        'export',
        '--config',
        boxConfigPath,
        '--out',
        exportDir,
        '--license',
        'Apache-2.0',
      ],
      envPub
    );
    const exportReport = JSON.parse(exportedRun.stdout);
    assert.equal(exportReport.ok, true);
    assert.equal(exportReport.images.length, 1);
    assert.equal(exportReport.images[0].scope, 'skills');
    assert.equal(exportReport.images[0].sha256, pin.sha256);
    assert.equal(exportReport.images[0].stateRoot, pin.stateRoot);

    const builtBytes = await readFile(
      path.join(publisherHome, '.knolo/box/skills.v5')
    );
    const exportedBytes = await readFile(path.join(exportDir, 'skills.v5'));
    assert.equal(exportedBytes.equals(builtBytes), true);
    await assert.rejects(readFile(path.join(exportDir, 'memory.v5')));
    await assert.rejects(readFile(path.join(exportDir, 'transcripts.v5')));

    const imageDir = path.join(receiverHome, 'image');
    const auditDir = path.join(receiverHome, 'audit');
    await mkdir(imageDir, { recursive: true });
    await mkdir(auditDir, { recursive: true });

    const mountedImagePath = path.join(imageDir, 'skills.v5');
    const mountedPolicyPath = path.join(imageDir, 'policy.json');
    await copyFile(path.join(exportDir, 'skills.v5'), mountedImagePath);
    await copyFile(
      path.join(publisherHome, '.knolo/box/policy.json'),
      mountedPolicyPath
    );

    const verifyCli = await mustRun(
      'knolo verify',
      cliBin,
      ['verify', mountedImagePath],
      envRecv
    );
    const verifiedImage = JSON.parse(verifyCli.stdout);
    assert.equal(verifiedImage.verified, true);
    assert.equal(verifiedImage.stateRoot, pin.stateRoot);

    const mcpConfigPath = path.join(receiverHome, 'knolo-mcp.json');
    await mustRun(
      'knolo mount add',
      cliBin,
      [
        'mount',
        'add',
        `sha256:${pin.sha256}`,
        '--path',
        mountedImagePath,
        '--policy',
        mountedPolicyPath,
        '--config',
        mcpConfigPath,
        '--id',
        'skills',
        '--agent',
        'bolt-diy',
        '--audit-dir',
        auditDir,
      ],
      envRecv
    );

    // Fail-closed checks: missing config, relative config path, and tampered bytes.
    const missingRun = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(receiverHome, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, env: envRecv, encoding: 'utf8' }
    );
    assert.notEqual(missingRun.status, 0);
    assert.equal(missingRun.stdout, '');
    assert.match(missingRun.stderr, /IMAGE_UNAVAILABLE/);

    const relativeRun = spawnSync(
      process.execPath,
      [mcpBin, '--config', 'relative-knolo-mcp.json'],
      { cwd: repoRoot, env: envRecv, encoding: 'utf8' }
    );
    assert.notEqual(relativeRun.status, 0);
    assert.equal(relativeRun.stdout, '');

    const tamperedImagePath = path.join(receiverHome, 'tampered-skills.v5');
    const tamperedBytes = Buffer.from(exportedBytes);
    tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
    await writeFile(tamperedImagePath, tamperedBytes);
    const tamperedConfigPath = path.join(receiverHome, 'tampered-mcp.json');
    const mountedConfig = JSON.parse(await readUtf8Fatal(mcpConfigPath));
    await writeFile(
      tamperedConfigPath,
      `${JSON.stringify(
        {
          ...mountedConfig,
          mounts: [{ ...mountedConfig.mounts[0], path: tamperedImagePath }],
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    const tamperedRun = spawnSync(
      process.execPath,
      [mcpBin, '--config', tamperedConfigPath],
      { cwd: repoRoot, env: envRecv, encoding: 'utf8' }
    );
    assert.notEqual(tamperedRun.status, 0);
    assert.equal(tamperedRun.stdout, '');
    assert.match(tamperedRun.stderr, /IMAGE_INVALID/);

    const directoryConfigRun = spawnSync(
      process.execPath,
      [mcpBin, '--config', imageDir],
      { cwd: repoRoot, env: envRecv, encoding: 'utf8' }
    );
    assert.notEqual(directoryConfigRun.status, 0);
    assert.equal(directoryConfigRun.stdout, '');
    assert.match(directoryConfigRun.stderr, /IMAGE_UNAVAILABLE/);

    // Fail-closed audit check: an unwritable auditDir returns AUDIT_UNAVAILABLE and no hits.
    const auditBlocker = path.join(receiverHome, 'not-a-directory');
    await writeFile(auditBlocker, 'blocked', 'utf8');
    const blockedAuditConfigPath = path.join(
      receiverHome,
      'blocked-audit-mcp.json'
    );
    await writeFile(
      blockedAuditConfigPath,
      `${JSON.stringify(
        { ...mountedConfig, auditDir: path.join(auditBlocker, 'audit') },
        null,
        2
      )}\n`,
      'utf8'
    );
    const blockedChild = spawn(
      process.execPath,
      [mcpBin, '--config', blockedAuditConfigPath],
      { cwd: repoRoot, env: envRecv, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    let blockedStdout = '';
    let blockedStderr = '';
    const blockedMessages = [];
    blockedChild.stdout.setEncoding('utf8');
    blockedChild.stderr.setEncoding('utf8');
    blockedChild.stdout.on('data', (chunk) => {
      blockedStdout += chunk;
      const lines = blockedStdout.split('\n');
      blockedStdout = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{')) {
          blockedMessages.push(JSON.parse(trimmed));
        }
      }
    });
    blockedChild.stderr.on('data', (chunk) => {
      blockedStderr += chunk;
    });
    const waitBlockedId = (id, timeoutMs = 20000) =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const found = blockedMessages.find((msg) => msg.id === id);
          if (found) {
            clearInterval(timer);
            resolve(found);
            return;
          }
          if (Date.now() - started > timeoutMs) {
            clearInterval(timer);
            reject(
              new Error(
                `Timed out waiting for blocked-audit response id=${id}: ${blockedStderr}`
              )
            );
          }
        }, 20);
      });
    try {
      blockedChild.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            clientInfo: { name: 'bolt-diy-audit-check', version: '0.0.0' },
          },
        })}\n`
      );
      await waitBlockedId(1);
      blockedChild.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          method: 'notifications/initialized',
        })}\n`
      );
      blockedChild.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'knolo_search',
            arguments: { query: 'webcontainer vite credentials', limit: 3 },
          },
        })}\n`
      );
      const blockedSearch = await waitBlockedId(2);
      assert.equal(blockedSearch.result?.isError, true);
      assert.equal(blockedSearch.result?.structuredContent, undefined);
      const blockedText = (blockedSearch.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      assert.match(blockedText, /^AUDIT_UNAVAILABLE:/);
      assert.equal(blockedText.includes('VITE_'), false);
    } finally {
      blockedChild.stdin.end();
      await stopChild(blockedChild);
    }

    // Start @knolo/mcp over real stdio and exercise all four read-only tools.
    const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
      cwd: repoRoot,
      env: envRecv,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    const messages = [];
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{')) {
          messages.push(JSON.parse(trimmed));
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk;
    });

    const send = (payload) => {
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    };

    const waitForId = (id, timeoutMs = 20000) =>
      new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
          const found = messages.find((msg) => msg.id === id);
          if (found) {
            clearInterval(timer);
            resolve(found);
            return;
          }
          if (child.exitCode !== null) {
            clearInterval(timer);
            reject(
              new Error(
                `MCP server exited early (${child.exitCode}): ${stderrBuf}`
              )
            );
            return;
          }
          if (Date.now() - started > timeoutMs) {
            clearInterval(timer);
            reject(
              new Error(
                `Timed out waiting for MCP response id=${id}: ${stderrBuf}`
              )
            );
          }
        }, 20);
      });

    let receiptId = '';
    let toolNames = [];

    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'bolt-diy-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');
      assert.equal(initResp.result?.serverInfo?.version, '0.2.6');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const listedTools = listResp.result?.tools ?? [];
      toolNames = listedTools.map((tool) => tool.name).sort();
      assert.deepEqual(toolNames, [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]);
      for (const tool of listedTools) {
        assert.equal(
          tool.description,
          expectedToolDescriptions[tool.name],
          `shared tool description changed for ${tool.name}`
        );
      }

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await waitForId(3);
      assert.equal(Boolean(statusResp.error), false);
      assert.notEqual(statusResp.result?.isError, true);
      const mounts = statusResp.result?.structuredContent?.mounts ?? [];
      assert.equal(mounts.length, 1);
      assert.equal(mounts[0].imageId, 'skills');
      assert.equal(mounts[0].stateRoot, pin.stateRoot);

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            query: 'webcontainer vite credentials',
            imageIds: ['skills'],
            limit: 3,
          },
        },
      });
      const searchResp = await waitForId(4);
      assert.equal(Boolean(searchResp.error), false);
      assert.notEqual(searchResp.result?.isError, true);
      const searchBody = searchResp.result?.structuredContent;
      assert.ok((searchBody?.hits?.length ?? 0) >= 1);
      const hit = searchBody.hits[0];
      assert.equal(hit.imageId, 'skills');
      assert.equal(hit.stateRoot, pin.stateRoot);
      assert.match(hit.excerpt, /VITE_/);
      receiptId = searchBody.receipts?.[0]?.receiptId ?? '';
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

      send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: hit.imageId,
            objectId: hit.objectId,
            stateRoot: hit.stateRoot,
          },
        },
      });
      const getResp = await waitForId(5);
      assert.equal(Boolean(getResp.error), false);
      assert.notEqual(getResp.result?.isError, true);
      assert.match(
        getResp.result?.structuredContent?.content ?? '',
        /WebContainers to 0\.0\.0\.0/
      );

      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'skills' } },
      });
      const verifyResp = await waitForId(6);
      assert.equal(Boolean(verifyResp.error), false);
      assert.notEqual(verifyResp.result?.isError, true);
      const verifyEntry = verifyResp.result?.structuredContent?.results?.[0];
      assert.equal(verifyEntry?.valid, true);
      assert.equal(verifyEntry?.stateRoot, pin.stateRoot);
    } finally {
      child.stdin.end();
      await stopChild(child);
    }

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.deepEqual(auditFiles, [`${receiptId}.json`]);
    const auditRecord = JSON.parse(
      await readUtf8Fatal(path.join(auditDir, `${receiptId}.json`))
    );
    assert.equal(auditRecord.version, 'openclaw-knolo-query-v1');

    const bundlePath = path.join(receiverHome, 'query.receipt.json');
    await mustRun(
      'knolo receipt export',
      cliBin,
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        mcpConfigPath,
        '--out',
        bundlePath,
        '--redact',
      ],
      envRecv
    );

    const verifiedReceiptRun = await mustRun(
      'knolo receipt verify',
      cliBin,
      ['receipt', 'verify', bundlePath, '--pack', mountedImagePath],
      envRecv
    );
    const verifiedReceipt = JSON.parse(verifiedReceiptRun.stdout);
    assert.equal(verifiedReceipt.ok, true);
    assert.equal(verifiedReceipt.version, 'knolo-receipt-bundle-v1');
    assert.equal(verifiedReceipt.type, 'openclaw-knolo-query-v1');
    assert.equal(verifiedReceipt.receiptId, receiptId);
    assert.equal(verifiedReceipt.byteSha256, pin.sha256);
    assert.equal(verifiedReceipt.stateRoot, pin.stateRoot);
    assert.equal(verifiedReceipt.principal, 'box:reader');
    assert.equal(verifiedReceipt.redactedCaller, true);
    assert.equal(verifiedReceipt.integrity, 'record-and-replay');
    assert.equal(verifiedReceipt.decision, 'allow');

    const citedReceiptRun = await mustRun(
      'knolo receipt cite',
      cliBin,
      ['receipt', 'cite', bundlePath, '--pack', mountedImagePath],
      envRecv
    );
    const citedReceipt = JSON.parse(citedReceiptRun.stdout);
    assert.equal(citedReceipt.version, 'knolo-verified-answer-v1');
    assert.equal(citedReceipt.pack.byteSha256, pin.sha256);
    assert.equal(citedReceipt.pack.stateRoot, pin.stateRoot);

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'bolt.diy',
          mcpPackage: publishedMcp,
          tools: toolNames,
          sha256: pin.sha256,
          stateRoot: pin.stateRoot,
          receiptId,
          receiptVerified: verifiedReceipt.ok,
          citeVersion: citedReceipt.version,
          failClosed: [
            'missing-config',
            'relative-config',
            'directory-config',
            'tampered-image',
            'unwritable-audit',
          ],
        },
        null,
        2
      )
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
