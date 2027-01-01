import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('Node mountPack rejects non-OK HTTP responses instead of parsing error bodies as pack bytes', async (t) => {
  const validBytes = await buildPack([{ id: 'doc1', text: 'hello knolo pack' }]);
  const server = http.createServer((req, res) => {
    if (req.url === '/ok.knolo') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(Buffer.from(validBytes));
      return;
    }
    res.writeHead(404, 'Not Found', { 'content-type': 'text/plain' });
    res.end('Not Found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();

  await assert.rejects(
    () => mountPack({ src: `http://127.0.0.1:${port}/missing.knolo` }),
    /Failed to fetch pack: HTTP 404/
  );

  const pack = await mountPack({ src: `http://127.0.0.1:${port}/ok.knolo` });
  assert.deepEqual(pack.blocks, ['hello knolo pack']);
});
