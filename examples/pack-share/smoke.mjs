import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const guidePath = path.join(repoRoot, 'docs/guides/pack-share-mount.md');

function versionOf(relativePath) {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), 'utf8'))
    .version;
}

function fences(markdown) {
  return [...markdown.matchAll(/```bash\n([\s\S]*?)```/g)].map(
    (match) => match[1]
  );
}

function kind(body) {
  const first = body.split('\n').find((line) => line.trim().length > 0) ?? '';
  if (first.startsWith('# Network')) return 'network';
  if (first.startsWith('# Host install')) return 'host';
  if (first.startsWith('# Server')) return 'server';
  if (first.startsWith('# This fails')) return 'fails';
  return 'run';
}

function runBash(body, env) {
  return new Promise((resolve) => {
    const child = spawn('bash', ['--noprofile', '--norc', '-c', body], {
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
    child.on('exit', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function jsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line));
}

function waitFor(read, ready, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      let found;
      try {
        found = read().find(ready);
      } catch (error) {
        clearInterval(timer);
        reject(error);
        return;
      }
      if (found) {
        clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out waiting for the server'));
      }
    }, 25);
  });
}

function startServer(body, env) {
  const child = spawn('bash', ['--noprofile', '--norc', '-c', body], {
    cwd: repoRoot,
    env,
    detached: true,
    stdio: ['pipe', 'pipe', 'pipe'],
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
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  return {
    child,
    send,
    read: () => jsonLines(stdout),
    output: () => ({ stdout, stderr }),
  };
}

function stopServer(child) {
  if (!child?.pid || child.killed) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

async function initialize(session, name) {
  session.send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name, version: '0.0.0' },
    },
  });
  const initialized = await waitFor(
    session.read,
    (message) => message.id === 1,
    90000
  );
  assert.equal(initialized.result.protocolVersion, '2025-11-25');
  assert.equal(initialized.result.serverInfo.name, 'knolo');
  session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const listed = await waitFor(
    session.read,
    (message) => message.id === 2,
    20000
  );
  const names = listed.result.tools.map((tool) => tool.name);
  for (const toolName of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]) {
    assert.equal(names.includes(toolName), true, toolName);
  }
}

test('the pack guide smoke covers every command', async () => {
  for (const relativePath of [
    'packages/core/dist/index.js',
    'packages/box/dist/cli.js',
    'packages/knolo-tools/dist/index.js',
    'packages/mcp/dist/cli.js',
  ]) {
    await readFile(path.join(repoRoot, relativePath));
  }
  const guide = await readFile(guidePath, 'utf8');
  const cli = versionOf('packages/cli/package.json');
  const box = versionOf('packages/box/package.json');
  const mcp = versionOf('packages/mcp/package.json');
  const core = versionOf('packages/core/package.json');
  assert.match(guide, new RegExp(`@knolo/cli@${cli}`));
  assert.match(guide, new RegExp(`@knolo/box@${box}`));
  assert.match(guide, new RegExp(`@knolo/mcp@${mcp}`));
  assert.match(guide, new RegExp(`@knolo/core@${core}`));
  assert.match(guide, /box:reader/);
  assert.match(guide, /openclaw-knolo-query-v1/);
  assert.match(guide, /2025-11-25/);
  assert.match(guide, /artifactVerified/);
  assert.match(guide, /5\.1\.0/);
  assert.match(guide, /5\.5\.0/);
  assert.match(guide, /did not upload/);
  assert.match(guide, /knolo\.config\.json/);
  assert.match(guide, /knolo add\s+refund-notes \.\/skills\.v5/);
  assert.match(guide, /#275/);
  assert.match(guide, /#276/);
  assert.match(guide, /#277/);
  assert.match(guide, /not call the public registry/);
  const pluginReadme = await readFile(
    path.join(repoRoot, 'plugins/knolo-box/README.md'),
    'utf8'
  );
  assert.match(
    pluginReadme,
    /grok plugin install HiveForensics-AI\/knolo-core#plugins\/knolo-box --trust/
  );
  assert.match(pluginReadme, /pack-share-mount\.md/);

  const blocks = fences(guide);
  assert.equal(blocks.length > 0, true);
  const publisher = await mkdtemp(path.join(tmpdir(), 'knolo-pack-pub-'));
  const receiver = await mkdtemp(path.join(tmpdir(), 'knolo-pack-recv-'));
  const env = { ...process.env };
  for (const name of [
    'GROK_HOME',
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_MCP_CONFIG',
    'KNOLO_HUB_URL',
  ]) {
    delete env[name];
  }
  env.KNOLO_PACK_PUBLISHER = publisher;
  env.KNOLO_PACK_RECEIVER = receiver;
  env.KNOLO_PACK_AUDIT = '';
  const servers = [];
  try {
    let sawBuild = false;
    let expectedStateRoot;
    let sawMount = false;
    let sawReceiver = false;
    for (const body of blocks) {
      const mode = kind(body);
      if (
        /\bpublish\b|\badd hiveforensicsai\b/.test(body) &&
        mode !== 'network'
      ) {
        throw new Error('publish and hub add must be marked network');
      }
      if (/grok plugin install/.test(body) && mode !== 'host') {
        throw new Error('plugin install must be marked host');
      }
      if (mode === 'network' || mode === 'host') continue;
      if (mode === 'fails') {
        const failed = await runBash(body, env);
        assert.notEqual(failed.code, 0, `${failed.stdout}\n${failed.stderr}`);
        if (body.includes('knolo-mcp.mjs') && !body.includes('--config')) {
          assert.equal(failed.stdout, '');
          assert.match(failed.stderr, /QUERY_INVALID/);
        } else {
          assert.match(failed.stderr, /V5 query result state root mismatch/);
        }
        continue;
      }
      if (mode === 'server') {
        const session = startServer(body, env);
        servers.push(session.child);
        try {
          if (body.includes('knolo-box.mjs mcp')) {
            await initialize(session, 'pack-publisher');
          } else {
            await initialize(session, 'pack-receiver');
            session.send({
              jsonrpc: '2.0',
              id: 3,
              method: 'tools/call',
              params: {
                name: 'knolo_search',
                arguments: {
                  query: 'packguide refund',
                  imageIds: ['skills'],
                },
              },
            });
            const searched = await waitFor(
              session.read,
              (message) => message.id === 3,
              20000
            );
            assert.notEqual(searched.result.isError, true);
            const hit = searched.result.structuredContent.hits[0];
            assert.match(hit.excerpt, /packguide/);
            assert.equal(hit.imageId, 'skills');
            const receipt = searched.result.structuredContent.receipts[0];
            assert.match(receipt.receiptId, /^qr_/);
            const auditPath = path.join(
              receiver,
              'audit',
              `${receipt.receiptId}.json`
            );
            const audit = JSON.parse(await readFile(auditPath, 'utf8'));
            assert.equal(audit.version, 'openclaw-knolo-query-v1');
            assert.equal(audit.queryResult.version, 1);
            env.KNOLO_PACK_AUDIT = auditPath;
            session.send({
              jsonrpc: '2.0',
              id: 4,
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
            const loaded = await waitFor(
              session.read,
              (message) => message.id === 4,
              20000
            );
            assert.notEqual(loaded.result.isError, true);
            assert.match(loaded.result.structuredContent.content, /packguide/);
            session.send({
              jsonrpc: '2.0',
              id: 5,
              method: 'tools/call',
              params: {
                name: 'knolo_verify',
                arguments: { imageId: 'skills' },
              },
            });
            const verified = await waitFor(
              session.read,
              (message) => message.id === 5,
              20000
            );
            assert.notEqual(verified.result.isError, true);
            assert.equal(
              verified.result.structuredContent.results[0].valid,
              true
            );
            assert.equal(
              verified.result.structuredContent.results[0].stateRoot,
              hit.stateRoot
            );
            session.send({
              jsonrpc: '2.0',
              id: 6,
              method: 'tools/call',
              params: { name: 'knolo_status', arguments: {} },
            });
            const status = await waitFor(
              session.read,
              (message) => message.id === 6,
              20000
            );
            assert.notEqual(status.result.isError, true);
            assert.equal(
              status.result.structuredContent.mounts[0].stateRoot,
              hit.stateRoot
            );
            sawReceiver = true;
          }
        } catch (error) {
          const output = session.output();
          process.stderr.write(output.stderr);
          throw error;
        } finally {
          stopServer(session.child);
        }
        continue;
      }
      const ran = await runBash(body, env);
      assert.equal(ran.code, 0, `${ran.stdout}\n${ran.stderr}`);
      if (body.includes('knolo-box.mjs build')) {
        sawBuild = true;
        const output = path.join(publisher, '.knolo/box');
        const pins = JSON.parse(
          await readFile(path.join(output, 'pins.json'), 'utf8')
        );
        assert.deepEqual(Object.keys(pins.scopes), ['skills']);
        // Simulate a trusted channel independent of the transported files.
        env.KNOLO_PACK_SHA256 = pins.scopes.skills.sha256;
        expectedStateRoot = pins.scopes.skills.stateRoot;
        assert.equal(pins.scopes.memory, undefined);
        assert.equal(pins.scopes.transcripts, undefined);
        const policy = JSON.parse(
          await readFile(path.join(output, 'policy.json'), 'utf8')
        );
        assert.equal(policy.default, 'deny');
        assert.equal(
          policy.rules.every((rule) => rule.principal === 'box:reader'),
          true
        );
        const shared = JSON.parse(
          await readFile(path.join(output, 'knolo-mcp-shared.json'), 'utf8')
        );
        assert.deepEqual(
          shared.mounts.map((mount) => mount.id),
          ['skills']
        );
        assert.equal(shared.mounts[0].principal, 'box:reader');
        const primary = JSON.parse(
          await readFile(path.join(output, 'knolo-mcp.json'), 'utf8')
        );
        assert.equal(primary.agentId, 'publisher');
        assert.equal(primary.mounts[0].principal, 'box:reader');
        await assert.rejects(readFile(path.join(output, 'memory.v5')));
        await assert.rejects(readFile(path.join(output, 'transcripts.v5')));
        assert.match(ran.stdout, /"verified": true/);
      }
      if (body.includes('knolo-box.mjs export')) {
        const report = JSON.parse(ran.stdout);
        const pins = JSON.parse(
          await readFile(path.join(publisher, '.knolo/box/pins.json'), 'utf8')
        );
        assert.equal(report.ok, true);
        assert.deepEqual(
          report.images.map((item) => item.scope),
          ['skills']
        );
        assert.equal(report.images[0].sha256, pins.scopes.skills.sha256);
        assert.equal(report.images[0].stateRoot, pins.scopes.skills.stateRoot);
        const source = await readFile(
          path.join(publisher, '.knolo/box/skills.v5')
        );
        const copy = await readFile(path.join(publisher, 'export/skills.v5'));
        assert.deepEqual(copy, source);
        await assert.rejects(
          readFile(path.join(publisher, 'export/memory.v5'))
        );
        env.KNOLO_PACK_DIR = path.join(receiver, 'incoming');
        await rename(path.join(publisher, 'export'), env.KNOLO_PACK_DIR);
      }
      if (body.includes('knolo.mjs mount add')) {
        sawMount = true;
        const config = JSON.parse(
          await readFile(path.join(receiver, 'knolo-mcp.json'), 'utf8')
        );
        assert.equal(config.agentId, 'receiver');
        assert.equal(config.mounts.length, 1);
        assert.equal(config.mounts[0].principal, 'box:reader');
        assert.equal(config.mounts[0].sha256, env.KNOLO_PACK_SHA256);
        assert.equal(config.mounts[0].stateRoot, expectedStateRoot);
        assert.equal(
          config.mounts[0].path,
          path.join(env.KNOLO_PACK_DIR, 'skills.v5')
        );
        assert.equal(
          config.mounts[0].policyPath,
          path.join(env.KNOLO_PACK_DIR, 'policy.json')
        );
        assert.equal(JSON.stringify(config).includes('http'), false);
        assert.match(ran.stdout, /"verified": true/);
      }
      if (body.includes('query-result.json')) {
        const explained = JSON.parse(ran.stdout);
        assert.equal(explained.verified, true);
        assert.equal(explained.stateRoot, expectedStateRoot);
      }
    }
    assert.equal(sawBuild, true);
    assert.equal(sawMount, true);
    assert.equal(sawReceiver, true);
    assert.equal(env.KNOLO_PACK_AUDIT.length > 0, true);
    const visited = new Set(blocks.map(kind));
    for (const expected of ['host', 'network', 'server', 'fails', 'run']) {
      assert.equal(visited.has(expected), true, expected);
    }
  } finally {
    for (const child of servers) stopServer(child);
    await rm(publisher, { recursive: true, force: true });
    await rm(receiver, { recursive: true, force: true });
  }
});
