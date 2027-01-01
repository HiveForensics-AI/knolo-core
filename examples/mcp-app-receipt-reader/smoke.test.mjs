import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import {
  EXTENSION_ID,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { readExcerpts } from './reader.mjs';

const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const dir = '../windows-node-ci-pack/verification/';
const receipt = file(dir + 'search.receipt.json');
const image = file(dir + 'skills.v5');
const raw = await readFile(receipt);
const bundle = JSON.parse(raw.toString('utf8'));
const { bundleSha256 } = JSON.parse(
  await readFile(file(dir + 'search.cite.json'), 'utf8')
);
const bytes = await readFile(image);
const name = 'review_knolo_receipt';

async function openReader(t, paths, apps = true) {
  const extensions = apps
    ? { [EXTENSION_ID]: { mimeTypes: [RESOURCE_MIME_TYPE] } }
    : {};
  const client = new Client(
    { name: 'knolo-smoke', version: '1.0.0' },
    { capabilities: { extensions } }
  );
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [file('server.mjs'), ...paths, bundleSha256],
    })
  );
  return client;
}

test('replay returns the recorded byte ranges in order', () => {
  const review = readExcerpts(raw, bytes, bundleSha256);
  assert.equal(review.receiptId, bundle.receipt.receiptId);
  assert.equal(review.spans.length, 3);
  assert.deepEqual(
    review.spans.map(({ text, ...range }) => range),
    bundle.receipt.returned
  );
  assert.match(review.spans[1].text, /locator: lines 6-11/);
  for (const { start, end, text } of review.spans) {
    assert.equal(Buffer.byteLength(text), end - start);
  }

  const edited = structuredClone(bundle);
  edited.receipt.returned[0].end -= 1;
  const trimmed = Buffer.from(JSON.stringify(edited));
  assert.throws(
    () => readExcerpts(trimmed, bytes, bundleSha256),
    /trusted citation/
  );
});

test('a valid empty result stays empty', async () => {
  const empty = await readFile(file('../ci-receipt-verify/query.receipt.json'));
  const demo = await readFile(file('../glama/demo.v5'));
  const digest =
    'sha256-edf537be4474d76bf0e389dc0d5402a47bcae9a7f0a82dfbf268317c2139d4af';
  assert.deepEqual(readExcerpts(empty, demo, digest).spans, []);
});

test('a different image yields no evidence or local paths', async (t) => {
  const client = await openReader(t, [receipt, file('../glama/demo.v5')]);
  const result = await client.callTool({ name, arguments: {} });
  assert.equal(result.isError, true);
  assert.ok(!result._meta?.['io.knolo/review']);
  assert.ok(!JSON.stringify(result).includes(receipt));
});

test('the summary works without an Apps host', async (t) => {
  const client = await openReader(t, [receipt, image], false);
  const result = await client.callTool({ name, arguments: {} });
  assert.notEqual(result.isError, true);
  assert.match(result.content[0].text, /3 recorded excerpts/);
  assert.doesNotMatch(
    JSON.stringify(result.content),
    /windows-line-endings|box:reader/
  );
});

test('the view is static and receives only the projected review', async (t) => {
  const client = await openReader(t, [receipt, image]);
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    [name]
  );
  const uri = tools[0]._meta.ui.resourceUri;
  const {
    contents: [view],
  } = await client.readResource({ uri });
  assert.equal(view.mimeType, RESOURCE_MIME_TYPE);
  assert.match(view.text, /Query receipt/);
  assert.doesNotMatch(
    view.text,
    /windows-line-endings|box:reader|\/\* view \*\//
  );

  const result = await client.callTool({ name, arguments: {} });
  assert.deepEqual(
    result._meta['io.knolo/review'],
    readExcerpts(raw, bytes, bundleSha256)
  );
  assert.ok(!JSON.stringify(result).includes(bundle.principal));
  const extra = await client.callTool({
    name,
    arguments: { image: 'other.v5' },
  });
  assert.equal(extra.isError, true);

  if (process.env.KNOLO_BROWSER_TEST === '1') {
    const { testView } = await import('./browser.mjs');
    await testView(view.text, result);
  }
});
