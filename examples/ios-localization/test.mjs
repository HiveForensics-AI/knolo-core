import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '../../packages/mcp/dist/index.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const home = mkdtempSync(join(tmpdir(), 'ios-review-'));
function run(bin, ...args) {
  return execFileSync(process.execPath, [join(root, bin), ...args], {
    cwd: home,
    env: { ...process.env, HOME: home, USERPROFILE: home },
    encoding: 'utf8',
    timeout: 20000,
  });
}
const box = (...args) => run('packages/box/bin/knolo-box.mjs', ...args);
const cli = (...args) => run('packages/cli/bin/knolo.mjs', ...args);
const config = join(home, 'reader.json');
const image = join(home, 'public', 'skills.v5');
const dir = join(home, '.knolo', 'box');
const client = new Client({ name: 'ios-review', version: '1.0.0' });
try {
  mkdirSync(join(home, 'managed'));
  box(
    'init',
    '--config',
    'box.json',
    '--skills',
    join(root, 'examples/ios-localization/skills'),
    '--managed-skills',
    join(home, 'managed'),
    '--agent',
    'publisher'
  );
  box('build', '--config', 'box.json');
  box(
    'export',
    '--config',
    'box.json',
    '--out',
    'public',
    '--license',
    'Apache-2.0'
  );
  const { sha256, stateRoot } = JSON.parse(readFileSync(join(dir, 'pins.json')))
    .scopes.skills;
  cli(
    'mount',
    'add',
    'sha256:' + sha256,
    '--path',
    image,
    '--policy',
    join(dir, 'policy.json'),
    '--config',
    config,
    '--id',
    'skills',
    '--agent',
    'receiver',
    '--audit-dir',
    join(home, 'audit')
  );
  const { server } = await openKnoloMcp(config);
  const [c, s] = InMemoryTransport.createLinkedPair();
  await Promise.all([client.connect(c), server.connect(s)]);
  for (const [query, marker] of [
    ['placeholder parity', 'Ada'],
    ['plural branch', '100'],
    ['bidirectional checkout', 'AB-1207'],
    ['quasarnebula', null],
  ]) {
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query, limit: 1 },
    });
    assert.notEqual(result.isError, true);
    const { hits, receipts } = result.structuredContent;
    if (!marker) {
      assert.equal(hits.length, 0);
      continue;
    }
    assert.ok(hits[0].excerpt.includes(marker), hits[0].excerpt);
    assert.equal(hits[0].stateRoot, stateRoot);
    const bundle = join(home, marker + '.json');
    cli(
      'receipt',
      'export',
      receipts[0].receiptId,
      '--config',
      config,
      '--redact',
      '--out',
      bundle
    );
    const verified = cli('receipt', 'verify', bundle, '--pack', image);
    const cite = JSON.parse(cli('receipt', 'cite', bundle, '--pack', image));
    assert.equal(cite.pack.byteSha256, sha256);
    assert.equal(cite.pack.stateRoot, stateRoot);
    console.log(query, verified, JSON.stringify(cite));
  }
} finally {
  await client.close();
  rmSync(home, { recursive: true, force: true });
}
