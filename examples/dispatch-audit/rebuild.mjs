// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildBox } from '@knolo/box';
import { createKnoloMcp } from '@knolo/mcp';
import { pin } from './audit.mjs';

assert.ok(process.argv[2], 'pass the name of a fresh output directory');
const out = path.resolve(process.argv[2]);
const docs = path.join(out, 'notes');
// Only the fixture goes into the image. Never enumerate the caller's directory.
await mkdir(out);
await mkdir(docs);
const source = await readFile(new URL('./release.md', import.meta.url), 'utf8');
await writeFile(path.join(docs, 'release.md'), source.replaceAll('\r\n', '\n'));
const pins = await buildBox({
  agents: ['box'],
  agentId: 'box',
  grokHome: out,
  autoRebuild: false,
  output: out,
  scopes: {
    files: { roots: [docs] },
    skills: { roots: [] },
    memory: { roots: [] },
    transcripts: { roots: [] },
  },
});
assert.deepEqual(Object.keys(pins.scopes), ['files']);
assert.deepEqual(pins.skipped, []);
assert.equal(pins.scopes.files.sha256, pin.sha256);
assert.equal(pins.scopes.files.stateRoot, pin.stateRoot);

const config = JSON.parse(await readFile(path.join(out, 'knolo-mcp-shared.json'), 'utf8'));
const { service, server } = await createKnoloMcp(config);
try {
  const result = await service.search(
    { query: 'seabird', imageIds: ['files'], limit: 2 },
    { agentId: 'box' },
  );
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].stateRoot, pin.stateRoot);
  console.log(JSON.stringify({ ...pin, receiptId: result.hits[0].receiptId }, null, 2));
} finally {
  await server.close();
}
