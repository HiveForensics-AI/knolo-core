import assert from 'node:assert/strict';
import path from 'node:path';
import { buildBox, defaultBoxConfig, exportBox } from '@knolo/box';
import { openKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';

const root = path.resolve(process.argv[2]);
// The example reads only the generated rows, even on a configured machine.
const config = defaultBoxConfig({}, root);
config.output = path.join(root, 'box');
config.scopes = {
  files: { roots: [path.join(root, 'rows')] },
  skills: { roots: [] },
  memory: { roots: [] },
  transcripts: { roots: [] },
};
const pins = await buildBox(config);
assert.deepEqual(pins.skipped, []);
assert.deepEqual(Object.keys(pins.scopes), ['files']);
const report = await exportBox({
  config,
  scopes: ['files'],
  out: path.join(root, 'share'),
  license: 'Apache-2.0',
});
assert.ok(report.ok, JSON.stringify(report.findings));

const { server } = await openKnoloMcp(
  path.join(config.output, 'knolo-mcp-shared.json')
);
const client = new Client({ name: 'csv-row-reader', version: '1.0.0' });
const [toServer, toClient] = InMemoryTransport.createLinkedPair();
try {
  await Promise.all([server.connect(toClient), client.connect(toServer)]);
  async function call(name, args) {
    const reply = await client.callTool({ name, arguments: args });
    assert.ok(!reply.isError, JSON.stringify(reply.content));
    return reply.structuredContent;
  }
  const { hits } = await call('knolo_search', { query: '0042', limit: 3 });
  assert.equal(hits.length, 1);
  const { imageId, objectId, stateRoot, receiptId } = hits[0];
  const { content } = await call('knolo_get', { imageId, objectId, stateRoot });
  console.log(JSON.stringify({ objectId, stateRoot, receiptId, content }));
} finally {
  await client.close();
  await server.close();
}
