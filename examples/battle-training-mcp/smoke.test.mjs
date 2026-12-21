import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';

import { parseMcpResponse, runBattleTrainingSmoke } from './smoke.mjs';

test('parseMcpResponse decodes JSON and SSE frames', () => {
  assert.equal(parseMcpResponse('{"jsonrpc":"2.0","id":1,"result":{"v":1}}', 'application/json').result.v, 1);
  assert.equal(
    parseMcpResponse('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"v":2}}\n\n', 'text/event-stream').result.v,
    2,
  );
});

test('runBattleTrainingSmoke fetches tools and renders a Knolo-ready Markdown brief', async () => {
  const methods = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', () => {
      const msg = JSON.parse(body);
      methods.push(msg.method);
      if (msg.method === 'initialize') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'mcp-session-id': 'knolo-sess-1' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: { protocolVersion: '2025-03-26', serverInfo: { name: 'battle-training', version: '1.0' } },
          }),
        );
        return;
      }
      if (msg.method === 'notifications/initialized') {
        res.writeHead(202);
        res.end();
        return;
      }
      if (msg.method === 'tools/list') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'get_leaderboard' }] } }));
        return;
      }
      if (msg.method === 'tools/call') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: msg.id,
            result: { content: [{ type: 'text', text: '{"top":[{"bot":"alpha","rating":1250}]}' }] },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const out = await runBattleTrainingSmoke(`http://127.0.0.1:${port}/mcp`);
    assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
    assert.equal(out.toolCount, 1);
    assert.match(out.markdown, /# Battle Training Live Arena Snapshot/);
    assert.match(out.markdown, /"bot":"alpha"/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
