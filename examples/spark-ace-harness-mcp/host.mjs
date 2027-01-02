// Test driver for the pinned SparkACEHarness checkout. No model or API key is needed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepare } from './prepare.mjs';

const offline = {
  PI_OFFLINE: '1',
  PI_SKIP_VERSION_CHECK: '1',
  PI_TELEMETRY: '0',
};
const prefix = 'mcp__knolo__knolo_';
const tools = ['get', 'search', 'status', 'verify'];

// Isolate the host, kernel, session files and server from the caller's settings.
export async function runSparkKnolo({ sparkRoot, ...options }) {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo spark '));
  try {
    const env = { ...offline };
    for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    for (const key of [
      'HOME',
      'USERPROFILE',
      'APPDATA',
      'LOCALAPPDATA',
      'XDG_CONFIG_HOME',
      'XDG_DATA_HOME',
      'XDG_CACHE_HOME',
      'TMP',
      'TEMP',
      'TMPDIR',
      'SPARKACEHARNESS_HOME',
      'PI_CODING_AGENT_DIR',
    ])
      env[key] = root;
    for (const key of ['imagePath', 'policyPath']) {
      if (options[key]) options[key] = path.resolve(options[key]);
    }
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), '--worker'],
      {
        cwd: root,
        env,
        windowsHide: true,
        timeout: 80000,
        encoding: 'utf8',
        input: JSON.stringify({
          sparkRoot: path.resolve(sparkRoot),
          ...options,
        }),
      }
    );
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw new Error(result.stderr || 'SparkACEHarness worker failed.');
    return JSON.parse(result.stdout);
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

// Only the chat-completions stream is scripted. All tools run through Spark's kernel.
function scriptedChat(steps, abort) {
  let turn = 0;
  return createServer(async (req, res) => {
    try {
      assert.equal(req.url, '/v1/chat/completions');
      let text = '';
      for await (const chunk of req.setEncoding('utf8')) text += chunk;
      const { messages, tools: offered } = JSON.parse(text);
      const names = offered
        .map((tool) => tool.function.name)
        .filter((name) => name.startsWith(prefix));
      assert.deepEqual(
        names.sort(),
        tools.map((name) => prefix + name)
      );
      assert.equal(messages.at(-1).role, turn ? 'tool' : 'user');
      const index = turn++;
      const step = steps[index];
      if (step?.name === 'get') {
        // The kernel appends task state after the tool message's first JSON line.
        const { hits } = JSON.parse(messages.at(-1).content.split('\n')[0]);
        if (!hits.length) steps.pop();
        else {
          const { imageId, objectId, stateRoot, start, end } = hits[0];
          step.args = { imageId, objectId, stateRoot, start, end };
        }
      }
      const call = steps[index] && {
        index: 0,
        type: 'function',
        id: 'call_' + index,
        function: {
          name: prefix + step.name,
          arguments: JSON.stringify(step.args),
        },
      };
      const delta = call
        ? { role: 'assistant', tool_calls: [call] }
        : { role: 'assistant', content: 'done' };
      const frame = (delta, finish_reason) =>
        'data: ' +
        JSON.stringify({
          id: 'reply_' + index,
          object: 'chat.completion.chunk',
          model: 'knolo-smoke',
          created: Math.floor(Date.now() / 1000),
          choices: [{ index: 0, delta, finish_reason }],
        }) +
        '\n\n';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        Connection: 'close',
      });
      res.end(
        frame(delta, null) +
          frame({}, call ? 'tool_calls' : 'stop') +
          'data: [DONE]\n\n'
      );
    } catch (error) {
      abort.abort(error);
      res.end();
    }
  });
}

async function exercise({ sparkRoot, query = 'refunds', ...options }) {
  const source = path.join(sparkRoot, 'packages/core/src');
  const { McpServers } = await import(
    pathToFileURL(path.join(source, 'mcp/servers.js'))
  );
  const { AgentKernel } = await import(
    pathToFileURL(path.join(source, 'harness/kernel.js'))
  );
  const directory = path.resolve('mcp');
  const { mount, auditDir, entry } = await prepare(directory, options);
  const servers = new McpServers({ directory });
  assert.deepEqual(await servers.list(), [{ name: 'knolo', ...entry }]);
  await servers.save('knolo', entry);
  await servers.setEnabled('knolo', false);
  assert.equal(await servers.forRun(), null);
  await servers.setEnabled('knolo', true);
  const [server] = await servers.status({ signal: AbortSignal.timeout(20000) });
  assert.equal(server.name, 'knolo');
  if (server.state === 'failed') {
    assert.deepEqual(server.tools, []);
    assert.deepEqual(await readdir(auditDir), []);
    throw new Error(
      'Knolo discovery failed. Check the MCP build, pins and policy.'
    );
  }
  assert.equal(server.state, 'connected');
  assert.equal(server.exposure, 'direct');
  assert.deepEqual(
    server.tools.sort(),
    tools.map((name) => 'knolo_' + name)
  );

  const workspace = path.resolve('workspace');
  await mkdir(workspace);
  const search = { query, imageIds: [mount.id], limit: 1 };
  const steps = [
    { name: 'search', args: search, deny: true },
    { name: 'status', args: {} },
    { name: 'verify', args: { imageId: mount.id } },
    { name: 'search', args: search },
    { name: 'get' },
  ];
  const abort = new AbortController();
  const chat = scriptedChat(steps, abort);
  chat.listen(0, '127.0.0.1');
  await once(chat, 'listening');
  const result = { tools: server.tools, get: null, decisions: [] };
  try {
    let pending, permission;
    const run = new AgentKernel().run({
      directory: path.resolve('agent'),
      workspace,
      text: 'Read the local example.',
      systemPrompt: 'Use only the supplied Knolo tools.',
      resources: { mcp: await servers.forRun() },
      runtimeEnvironment: offline,
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(40000)]),
      profile: {
        baseUrl: 'http://127.0.0.1:' + chat.address().port + '/v1',
        modelId: 'knolo-smoke',
        toolMode: 'confirm',
        contextWindow: 64000,
        outputTokenLimit: 1024,
      },
      waitForInteraction: async (id) => {
        assert.equal(id, permission.id);
        const decision = permission.decision;
        permission = undefined;
        result.decisions.push(decision);
        return decision;
      },
    });
    for await (const { type, part, interaction } of run) {
      if (type === 'interaction.requested') {
        const step = steps[result.decisions.length];
        assert.equal(interaction.kind, 'permission');
        assert.equal(interaction.toolPartId, pending.id);
        assert.equal(pending.name, prefix + step.name);
        assert.deepEqual(JSON.parse(pending.input), step.args);
        assert.deepEqual(JSON.parse(interaction.details), step.args);
        permission = {
          id: interaction.id,
          decision: step.deny ? 'deny' : 'allow',
        };
      }
      if (part?.type !== 'tool') continue;
      pending = part;
      if (!['completed', 'failed'].includes(part.status)) continue;
      const step = steps[result.decisions.length - 1];
      assert.equal(part.name, prefix + step.name);
      if (step.deny) {
        assert.equal(part.status, 'failed');
        assert.match(part.summary, /denied/i);
        assert.deepEqual(await readdir(auditDir), []);
      } else {
        assert.equal(part.status, 'completed');
        result[step.name] = JSON.parse(part.summary);
      }
    }
    abort.signal.throwIfAborted();
    assert.deepEqual(
      result.decisions,
      steps.map((step) => (step.deny ? 'deny' : 'allow'))
    );
    const [receipt] = result.search.receipts;
    assert.deepEqual(await readdir(auditDir), [receipt.receiptId + '.json']);
    result.receipt = JSON.parse(
      await readFile(path.join(auditDir, receipt.receiptId + '.json'), 'utf8')
    );
    return result;
  } finally {
    chat.close();
    chat.closeAllConnections();
  }
}

if (import.meta.main && process.argv[2] === '--worker') {
  process.stdout.write(
    JSON.stringify(await exercise(JSON.parse(readFileSync(0, 'utf8'))))
  );
}
