// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  copyFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '@knolo/mcp';
import { audit } from './fixture.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '../..');
const work = mkdtempSync(join(tmpdir(), 'knolo-board-'));
const sample = join(here, 'sample');
const record = process.argv[2] === '--record';
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
function run(bin, ...args) {
  return execFileSync(
    process.execPath,
    [
      join(
        root,
        'packages',
        bin,
        'bin',
        bin === 'box' ? 'knolo-box.mjs' : 'knolo.mjs'
      ),
      ...args,
    ],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, HOME: work, USERPROFILE: work },
      timeout: 30000,
    }
  );
}
try {
  console.log('Board, all 901 page boundaries checked', audit());
  const box = join(work, 'box.json');
  const built = join(work, '.knolo', 'box');
  const managed = join(work, 'managed');
  mkdirSync(managed);
  run(
    'box',
    'init',
    '--config',
    box,
    '--skills',
    join(here, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  run('box', 'build', '--config', box);
  run(
    'box',
    'export',
    '--config',
    box,
    '--out',
    join(work, 'export'),
    '--license',
    'Apache-2.0'
  );
  const image = join(work, 'export', 'skills.v5');
  const { sha256, stateRoot } = json(join(built, 'pins.json')).scopes.skills;
  const pins = { sha256, stateRoot };
  assert.equal(
    createHash('sha256').update(readFileSync(image)).digest('hex'),
    sha256
  );
  if (!record) {
    assert.deepEqual(pins, json(join(sample, 'pins.json')));
    assert.deepEqual(
      readFileSync(image),
      readFileSync(join(sample, 'skills.v5'))
    );
  }
  const config = join(work, 'reader.json');
  const auditDir = join(work, 'audit');
  mkdirSync(auditDir);
  writeFileSync(
    config,
    JSON.stringify({
      agentId: 'board',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: image,
          ...pins,
          policyPath: join(built, 'policy.json'),
          agents: ['board'],
          principal: 'box:reader',
        },
      ],
    })
  );
  const { server } = await openKnoloMcp(config);
  const client = new Client({ name: 'board-audit', version: '1.0.0' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  const receipt = (...args) => JSON.parse(run('cli', 'receipt', ...args));
  try {
    await Promise.all([client.connect(left), server.connect(right)]);
    for (const [query, needle] of [
      ['extended hour', 'service date'],
      ['calendar exceptions', 'service_id'],
      ['audit collisions', 'lookback'],
    ]) {
      const response = await client.callTool({
        name: 'knolo_search',
        arguments: { query, limit: 1 },
      });
      const result =
        response.structuredContent ?? JSON.parse(response.content[0].text);
      assert.ok(!response.isError, JSON.stringify(result));
      assert.ok(
        result.hits[0]?.excerpt.includes(needle),
        JSON.stringify(result.hits[0])
      );
      const bundle = join(work, query + '.json');
      run(
        'cli',
        'receipt',
        'export',
        result.receipts[0].receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        bundle
      );
      const check = receipt('verify', bundle, '--pack', image);
      const cite = receipt('cite', bundle, '--pack', image);
      assert.equal(check.ok, true);
      assert.equal(check.redactedCaller, true);
      assert.equal(check.integrity, 'record-and-replay');
      assert.equal(cite.pack.stateRoot, stateRoot);
      assert.equal(cite.pack.byteSha256, sha256);
      console.log(query, check.integrity, cite.pack.stateRoot);
      if (query === 'calendar exceptions' && record) {
        mkdirSync(sample, { recursive: true });
        for (const [name, data] of Object.entries({ pins, check, cite })) {
          writeFileSync(
            join(sample, name + '.json'),
            JSON.stringify(data, null, 2) + '\n'
          );
        }
        copyFileSync(image, join(sample, 'skills.v5'));
        copyFileSync(bundle, join(sample, 'receipt.json'));
      }
    }
  } finally {
    await client.close();
    await server.close();
  }
  for (const [command, name] of [
    ['verify', 'check'],
    ['cite', 'cite'],
  ]) {
    const report = receipt(
      command,
      join(sample, 'receipt.json'),
      '--pack',
      image
    );
    assert.deepEqual(report, json(join(sample, name + '.json')));
  }
  console.log(
    'Saved receipt and citation replayed against the rebuilt image.',
    pins
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
