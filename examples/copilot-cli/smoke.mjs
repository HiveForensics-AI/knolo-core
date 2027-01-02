// Offline smoke test for examples/copilot-cli/mcp-config.json.
//
// The first two tests run the workspace @knolo/mcp server against the pinned
// image in examples/glama. The third test runs the real GitHub Copilot CLI. It
// is skipped unless COPILOT_CLI holds the command that starts the CLI:
//   COPILOT_CLI=copilot node --test examples/copilot-cli/smoke.mjs
// That test sets COPILOT_OFFLINE and serves a scripted model on 127.0.0.1, so
// it needs no GitHub account, no API key, and no network.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const demoDir = path.join(repoRoot, 'examples/glama');
const serverBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const query = 'enterprise refunds';
const wrongPin = '0'.repeat(64);

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const sample = await readJson(path.join(here, 'mcp-config.json'));

/** A temporary folder with an audit directory and a config that mounts the demo image. */
async function setup(t, pin) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-copilot-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 9 }));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir);
  const { sha256, stateRoot } = await readJson(path.join(demoDir, 'pins.json'));
  const config = path.join(root, 'knolo-mcp.json');
  const mount = {
    id: 'glama-demo',
    path: path.join(demoDir, 'demo.v5'),
    sha256: pin ?? sha256,
    stateRoot,
    policyPath: path.join(demoDir, 'policy.json'),
    agents: ['copilot-cli'],
    principal: 'mcp:reader',
  };
  await writeFile(
    config,
    JSON.stringify({ agentId: 'copilot-cli', auditDir, mounts: [mount] })
  );
  return { root, config, receipts: () => readdir(auditDir) };
}

/** Sends the requests to the workspace server, waits for every answer, and stops it. */
async function talk(config, requests) {
  const child = spawn(process.execPath, [serverBin, '--config', config]);
  const send = (message) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const answers = [];
  let rest = '';
  let stderr = '';
  child.stdin.on('error', () => {}); // A server with a wrong config is gone.
  child.stderr.setEncoding('utf8').on('data', (text) => (stderr += text));
  child.stdout.setEncoding('utf8').on('data', (text) => {
    const lines = (rest + text).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const { id, result } = JSON.parse(line);
      if (id !== undefined) answers[id] = result;
    }
    if (Object.keys(answers).length > requests.length) child.stdin.end();
  });
  const clientInfo = { name: 'copilot-cli-smoke', version: '0.0.0' };
  send({
    id: 0,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo },
  });
  send({ method: 'notifications/initialized' });
  requests.forEach((request, index) => send({ id: index + 1, ...request }));
  const [code] = await once(child, 'close');
  return { answers, code, stderr };
}

/**
 * An OpenAI-compatible endpoint. It calls the search tool once and then answers
 * with the text that the tool returned.
 */
async function scriptedModel(t) {
  const seen = { tools: [], results: [] };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    const { messages = [], tools = [], model } = body ? JSON.parse(body) : {};
    seen.tools = tools.map((tool) => tool.function.name);
    const last = messages.at(-1);
    const name = seen.tools.find((tool) => tool.endsWith('knolo_search'));
    let delta = { role: 'assistant', content: 'No Knolo tool.' };
    if (last?.role === 'tool') {
      seen.results.push(last.content);
      delta = { role: 'assistant', content: `Tool said: ${last.content}` };
    } else if (name) {
      const call = { name, arguments: JSON.stringify({ query }) };
      delta = {
        role: 'assistant',
        tool_calls: [
          { index: 0, id: 'call_1', type: 'function', function: call },
        ],
      };
    }
    const event = (choice) =>
      `data: ${JSON.stringify({ id: 'scripted', object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, ...choice }] })}\n\n`;
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write(event({ delta, finish_reason: null }));
    response.write(
      event({
        delta: {},
        finish_reason: delta.tool_calls ? 'tool_calls' : 'stop',
      })
    );
    response.end('data: [DONE]\n\n');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return { seen, url: `http://127.0.0.1:${server.address().port}/v1` };
}

test('the sample config names the tools that the server has', async (t) => {
  const { type, command, args, tools } = sample.mcpServers.knolo;
  assert.deepEqual([type, command], ['local', 'npx']);
  assert.deepEqual(args.slice(0, 3), ['-y', '@knolo/mcp@0.2.6', '--config']);
  assert.ok(path.posix.isAbsolute(args[3]), 'the config path is absolute');

  const { config, receipts } = await setup(t);
  const { answers } = await talk(config, [
    { method: 'tools/list' },
    {
      method: 'tools/call',
      params: { name: 'knolo_search', arguments: { query } },
    },
  ]);
  const names = answers[1].tools.map((tool) => tool.name);
  assert.deepEqual(names.sort(), [...tools].sort());
  const found = JSON.parse(answers[2].content[0].text);
  assert.match(found.hits[0].excerpt, /within 30 days/);
  assert.deepEqual(await receipts(), [`${found.receipts[0].receiptId}.json`]);
});

test('a missing config and a wrong pin stop the server', async (t) => {
  const { root } = await setup(t);
  const missing = await talk(path.join(root, 'missing.json'), []);
  assert.notEqual(missing.code, 0);
  const { config } = await setup(t, wrongPin);
  const wrong = await talk(config, []);
  assert.notEqual(wrong.code, 0);
  assert.match(wrong.stderr, /does not match its SHA-256 pin/);
});

const cli = process.env.COPILOT_CLI;
// The caller's own COPILOT_ settings, such as COPILOT_ALLOW_ALL, stay out.
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^COPILOT_/i.test(name))
);
test(
  'GitHub Copilot CLI searches the image and writes a receipt',
  { skip: cli ? false : 'COPILOT_CLI is not set' },
  async (t) => {
    async function ask({ pin, allow }) {
      const { root, config, receipts } = await setup(t, pin);
      const { seen, url } = await scriptedModel(t);
      const knolo = {
        ...sample.mcpServers.knolo,
        command: process.execPath,
        args: [serverBin, '--config', config],
      };
      await writeFile(
        path.join(root, 'mcp-config.json'),
        JSON.stringify({ mcpServers: { knolo } })
      );
      // The question is one word, so that no shell has to quote it.
      const command = `${cli} -s -p Refunds ${allow ? '--allow-tool knolo' : ''}`;
      const child = spawn(command, {
        cwd: root,
        shell: true,
        stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          ...cleanEnv,
          COPILOT_OFFLINE: 'true',
          COPILOT_HOME: root,
          COPILOT_CACHE_HOME: path.join(root, 'cache'),
          COPILOT_MODEL: 'scripted',
          COPILOT_PROVIDER_BASE_URL: url,
        },
      });
      let output = '';
      child.stdout.setEncoding('utf8').on('data', (text) => (output += text));
      const [code] = await once(child, 'close');
      assert.equal(code, 0);
      return { ...seen, output, receipts: await receipts() };
    }

    const allowed = await ask({ allow: true });
    const names = allowed.tools.filter((name) => name.includes('knolo_'));
    assert.equal(names.length, sample.mcpServers.knolo.tools.length);
    assert.equal(allowed.receipts.length, 1);
    assert.match(allowed.results[0], /within 30 days/);
    assert.ok(allowed.output.includes(path.parse(allowed.receipts[0]).name));

    // Without --allow-tool a run with -p denies the call: no search, no receipt.
    const denied = await ask({ allow: false });
    assert.equal(denied.results.length, 1);
    assert.doesNotMatch(denied.results[0], /within 30 days/);
    assert.deepEqual(denied.receipts, []);

    // With a wrong pin the CLI goes on without the Knolo tools.
    const wrong = await ask({ pin: wrongPin, allow: true });
    assert.ok(!wrong.tools.some((name) => name.includes('knolo_')));
    assert.deepEqual(wrong.receipts, []);
  }
);
