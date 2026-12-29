import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildPack } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

const bytes = await buildPack([{ id: 'a', text: 'refund within 30 days' }]);
const cut = bytes.slice(0, 30);
const message = async (src) => {
  try {
    await mountPack({ src });
  } catch (error) {
    return error.message;
  }
  return 'mounted';
};

test('an error of mountPack names the file of the pack', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-pack-source-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name, content) => {
    writeFileSync(join(dir, name), content);
    return join(dir, name);
  };
  const plain = await message(cut);
  const from = (path) => ` The pack could not be opened from ${path}.`;

  for (const path of [
    file('cut.knolo', cut),
    pathToFileURL(file('cut2.knolo', cut)).href,
  ])
    assert.equal(await message(path), plain + from(path));
  const url = pathToFileURL(file('cut3.knolo', cut)).href;
  assert.equal(await message(`${url}?token=secret#x`), plain + from(url));
  const zeros = file('zeros.knolo', Buffer.alloc(500));
  assert.ok((await message(zeros)).endsWith(from(zeros)));

  const folder = join(dir, 'packs');
  mkdirSync(folder);
  await assert.rejects(mountPack({ src: folder }), (error) => {
    assert.equal(error.code, 'EISDIR');
    // Node names the folder itself on Windows and not on Linux. Either way the
    // message has to name it, and only once.
    assert.equal(error.message.split(folder).length, 2);
    // The error is wrapped only where Node gave it no path.
    return (error.cause ?? error).code === 'EISDIR';
  });
  // The error of the text decoder has a code, but no path.
  const noText = Uint8Array.from(bytes);
  noText[40] = 0xff;
  const damaged = file('damaged.knolo', noText);
  await assert.rejects(mountPack({ src: damaged }), (error) => {
    assert.equal(error.code, error.cause.code);
    return error.message.endsWith(from(damaged));
  });
  // This error has the path already, and bytes have no name.
  const missing = join(dir, 'missing.knolo');
  assert.equal((await message(missing)).split(missing).length, 2);
  assert.doesNotMatch(plain, /could not be opened/);
  assert.equal(await message(file('good.knolo', bytes)), 'mounted');
});

test('an error of mountPack names the address without its query', async (t) => {
  const server = http.createServer((req, res) => {
    if (!req.url.startsWith('/cut.knolo')) res.writeHead(404, 'Not Found');
    res.end(cut);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(close);
  const host = `http://127.0.0.1:${server.address().port}`;

  assert.equal(
    await message(`${host}/none.knolo?token=secret#part`),
    `Failed to fetch pack: HTTP 404 Not Found. The address is ${host}/none.knolo.`
  );
  const from = ` The pack could not be opened from ${host}/cut.knolo.`;
  const src = `${host}/cut.knolo?token=secret`;
  assert.equal(await message(src), (await message(cut)) + from);
  server.closeAllConnections();
  await close();
  assert.ok((await message(src)).endsWith(from));
});
