import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const fixture = fileURLToPath(
  new URL('../google_adk_python/prepare-fixture.mjs', import.meta.url)
);
const mcp = fileURLToPath(
  new URL('../../packages/mcp/bin/knolo-mcp.mjs', import.meta.url)
);
const model = 'gpt-4o-mini';
const query = 'enterprise refunds';

// Only the provider is scripted. Goose must discover the tool, invoke it
// over stdio and send the result back in the next request.
function provider(tool, state) {
  return createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/v1/models') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            object: 'list',
            data: [{ id: model, object: 'model' }],
          })
        );
        return;
      }
      assert.equal(req.url, '/v1/chat/completions');
      assert.equal(req.method, 'POST');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const { messages, tools } = JSON.parse(Buffer.concat(chunks));
      const names = tools
        .map((t) => t.function.name)
        .filter((name) => name.startsWith('knolo__'));
      assert.deepEqual(
        names,
        ['knolo__' + tool],
        'recipe tool list did not reach Goose'
      );
      const last = messages.at(-1);
      const first = state.requests++ === 0;
      assert.equal(last.role, first ? 'user' : 'tool');
      if (!first) {
        assert.equal(last.tool_call_id, 'policy_lookup');
        state.response = JSON.parse(last.content);
      }

      const args = tool === 'knolo_search' ? { query, limit: 1 } : {};
      const delta = first
        ? {
            tool_calls: [
              {
                index: 0,
                id: 'policy_lookup',
                type: 'function',
                function: {
                  name: names[0],
                  arguments: JSON.stringify(args),
                },
              },
            ],
          }
        : { content: 'Done.' };
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const [part, finish] of [
        [{ role: 'assistant' }, null],
        [delta, null],
        [{}, first ? 'tool_calls' : 'stop'],
      ]) {
        const event = {
          id: 'chatcmpl-test',
          object: 'chat.completion.chunk',
          created: 1700000000,
          model,
          choices: [{ index: 0, delta: part, finish_reason: finish }],
        };
        res.write('data: ' + JSON.stringify(event) + '\n\n');
      }
      res.end('data: [DONE]\n\n');
    } catch (err) {
      state.error ??= err;
      res.writeHead(400).end('Unexpected provider request');
    }
  });
}

async function check(tool) {
  const dir = await mkdtemp(join(tmpdir(), 'knolo goose '));
  const state = { requests: 0 };
  const server = provider(tool, state);
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const host = 'http://127.0.0.1:' + server.address().port;
    const env = {
      PATH: process.env.PATH,
      HOME: dir,
      TMPDIR: dir,
      GOOSE_PATH_ROOT: dir,
      GOOSE_DISABLE_KEYRING: '1',
      GOOSE_DISABLE_SESSION_NAMING: 'true',
      GOOSE_TELEMETRY_ENABLED: 'false',
      OPENAI_BASE_URL: host + '/v1',
      OPENAI_HOST: host,
      OPENAI_BASE_PATH: 'v1/chat/completions',
      OPENAI_API_KEY: 'local-fixture-only',
      NO_PROXY: '127.0.0.1,localhost',
    };
    const opts = { cwd: dir, env, timeout: 30000 };
    const configPath = (
      await exec(process.execPath, [fixture, dir], opts)
    ).stdout.trim();
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const path = join(dir, 'recipe.json');
    await writeFile(
      path,
      JSON.stringify({
        title: 'Refund policy lookup',
        description: 'Check a pinned support image.',
        prompt:
          tool === 'knolo_search'
            ? 'Search for enterprise refunds and report the receipt ID.'
            : 'Report the status of the mounted support policy.',
        extensions: [
          {
            type: 'stdio',
            name: 'knolo',
            cmd: process.execPath,
            args: [mcp, '--config', configPath],
            description: 'Read a pinned Knowledge Image',
            available_tools: [tool],
          },
        ],
      })
    );
    await exec('goose', ['recipe', 'validate', path], opts);
    await exec(
      'goose',
      [
        'run',
        '--recipe',
        path,
        '--no-session',
        '--quiet',
        '--max-turns',
        '3',
        '--provider',
        'openai',
        '--model',
        model,
      ],
      opts
    );
    if (state.error) throw state.error;
    assert.equal(state.requests, 2);
    const files = await readdir(config.auditDir);
    if (tool === 'knolo_status') {
      const { mounts } = state.response;
      assert.equal(mounts.length, 1);
      assert.equal(mounts[0].status, 'ready');
      assert.equal(mounts[0].imageId, config.mounts[0].id);
      assert.equal(mounts[0].stateRoot, config.mounts[0].stateRoot);
      assert.deepEqual(files, []);
      console.log(
        'Status-only recipe: mount ready, search not advertised, no query receipts.'
      );
      return;
    }
    const [hit] = state.response.hits;
    assert.match(hit.objectId, /^sha256-[a-f0-9]{64}$/);
    assert.equal(
      hit.excerpt,
      'Annual enterprise refunds are available within 30 days.'
    );
    assert.equal(hit.stateRoot, config.mounts[0].stateRoot);
    assert.match(hit.receiptId, /^qr_/);
    assert.deepEqual(files, [hit.receiptId + '.json']);
    const receipt = JSON.parse(
      await readFile(join(config.auditDir, files[0]), 'utf8')
    );
    assert.equal(receipt.query, query);
    assert.equal(receipt.receiptId, hit.receiptId);
    assert.equal(receipt.stateRoot, hit.stateRoot);
    assert.equal(receipt.returned[0].objectId, hit.objectId);
    console.log(
      'Search recipe: Goose returned the excerpt and matching receipt ID.'
    );
  } catch (error) {
    throw state.error ?? error;
  } finally {
    server.close();
    server.closeAllConnections();
    await rm(dir, { recursive: true, force: true });
  }
}

await check('knolo_search');
await check('knolo_status');
