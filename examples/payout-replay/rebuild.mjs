// Build only the public schedule. No case data enters this process.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '../../packages/mcp/dist/index.js';

const cli = fileURLToPath(
  new URL('../../packages/cli/bin/knolo.mjs', import.meta.url)
);
const box = fileURLToPath(
  new URL('../../packages/box/bin/knolo-box.mjs', import.meta.url)
);
const root = mkdtempSync(join(tmpdir(), 'payout-replay-'));

function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: root,
      USERPROFILE: root,
      GROK_HOME: join(root, 'empty'),
    },
  });
}

async function query(config, shop) {
  const { server } = await openKnoloMcp(config);
  const client = new Client({ name: 'payout-replay', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const call = async (name, args) => {
      const result = await client.callTool({ name, arguments: args });
      assert.notEqual(result.isError, true, name);
      return result.structuredContent;
    };
    const { results } = await call('knolo_verify', {});
    assert.equal(results.length, 1);
    assert.equal(results[0].valid, true);
    const { hits, receipts } = await call('knolo_search', {
      query: shop,
      imageIds: ['files'],
      limit: 1,
    });
    assert.equal(hits.length, 1);
    const { imageId, stateRoot, objectId } = hits[0];
    const { content } = await call('knolo_get', {
      imageId,
      stateRoot,
      objectId,
    });
    assert.ok(content.includes('"shop":"' + shop + '"'));
    return receipts[0].receiptId;
  } finally {
    await client.close();
    await server.close();
  }
}

try {
  const source = join(root, 'cards');
  mkdirSync(source);
  copyFileSync(new URL('terms.md', import.meta.url), join(source, 'terms.md'));
  const config = {
    output: 'out',
    grokHome: 'empty',
    agents: ['demo'],
    agentId: 'demo',
    sessionId: 'public-demo',
    autoRebuild: false,
    scopes: {
      files: { roots: ['cards'] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  writeFileSync(join(root, 'box.json'), JSON.stringify(config));
  run(box, 'build', '--config', join(root, 'box.json'));

  const mcp = join(root, 'out', 'knolo-mcp-shared.json');
  const pack = join(root, 'out', 'files.v5');
  for (const shop of ['cedarshop', 'birchshop']) {
    const id = await query(mcp, shop);
    const bundle = join(root, shop + '.json');
    run(
      cli,
      'receipt',
      'export',
      id,
      '--config',
      mcp,
      '--out',
      bundle,
      '--redact'
    );
    const verify = JSON.parse(
      run(cli, 'receipt', 'verify', bundle, '--pack', pack)
    );
    const cite = JSON.parse(
      run(cli, 'receipt', 'cite', bundle, '--pack', pack)
    );
    assert.equal(verify.ok, true);
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.decision, 'allow');
    assert.equal(cite.pack.byteSha256, verify.byteSha256);
    assert.equal(cite.pack.stateRoot, verify.stateRoot);
    console.log(JSON.stringify({ shop, verify, cite }, null, 2));
  }
  if (process.argv[2]) {
    const out = resolve(process.argv[2]);
    mkdirSync(out);
    copyFileSync(pack, join(out, 'files.v5'));
    for (const shop of ['cedarshop', 'birchshop']) {
      copyFileSync(join(root, shop + '.json'), join(out, shop + '.json'));
    }
  } else {
    assert.deepEqual(
      readFileSync(pack),
      readFileSync(new URL('files.v5', import.meta.url))
    );
    console.log('Rebuilt the pinned image byte for byte.');
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
