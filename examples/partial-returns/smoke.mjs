import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { execFileSync } from 'node:child_process';
import { amounts } from './quote.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));

const box = fileURLToPath(
  new URL('../../packages/box/bin/knolo-box.mjs', import.meta.url)
);
const cli = fileURLToPath(
  new URL('../../packages/cli/bin/knolo.mjs', import.meta.url)
);
const shipped = join(here, 'verification');

test('two valid receipts, only one with enough information to quote', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'knolo-returns-'));
  t.after(() => {
    assert.equal(dirname(work), resolve(tmpdir()));
    rmSync(work, { recursive: true, force: true });
  });
  const configFile = join(work, 'box.config.json');
  const managed = join(work, 'managed');
  mkdirSync(managed);
  const env = {
    HOME: work,
    USERPROFILE: work,
    SystemRoot: process.env.SystemRoot,
  };
  function runBox(...args) {
    execFileSync(process.execPath, [box, ...args, '--config', configFile], {
      cwd: work,
      env,
    });
  }
  runBox(
    'init',
    '--skills',
    join(here, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  runBox('build');
  const evidence = join(work, 'export');
  runBox('export', '--out', evidence, '--license', 'Apache-2.0');
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  const built = join(work, '.knolo', 'box');
  const pin = read(join(built, 'pins.json')).scopes.skills;
  const image = join(evidence, 'skills.v5');

  function receipt(...args) {
    return JSON.parse(
      execFileSync(process.execPath, [cli, 'receipt', ...args], {
        cwd: work,
        env,
        encoding: 'utf8',
      })
    );
  }
  function replay(path) {
    const verified = receipt('verify', path, '--pack', image);
    const citation = receipt('cite', path, '--pack', image);
    assert.equal(verified.ok, true);
    assert.equal(verified.redactedCaller, true);
    assert.equal(verified.byteSha256, pin.sha256);
    assert.equal(citation.pack.stateRoot, pin.stateRoot);
    assert.equal(citation.pack.byteSha256, pin.sha256);
    return { verified, citation };
  }

  assert.deepEqual(
    replay(join(shipped, 'search.receipt.json')),
    read(join(shipped, 'proof.json'))
  );
  const config = {
    agentId: 'returns',
    auditDir: join(work, 'audit'),
    mounts: [
      {
        id: 'skills',
        path: image,
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath: join(built, 'policy.json'),
        principal: 'box:reader',
        agents: ['returns'],
      },
    ],
  };
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'partial-returns', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();

  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent;
  }

  try {
    await Promise.all([server.connect(st), client.connect(ct)]);
    const checked = await call('knolo_verify', { imageId: 'skills' });
    assert.equal(checked.results[0].valid, true);
    assert.equal(checked.results[0].stateRoot, pin.stateRoot);

    const configPath = join(work, 'mcp.json');
    writeFileSync(configPath, JSON.stringify(config));

    for (const limit of [1, 4]) {
      const result = await call('knolo_search', {
        query: 'torn labels',
        limit,
      });
      const id = result.receipts[0].receiptId;
      const bundle = receipt('export', id, '--redact', '--config', configPath);
      // Stdout export also works on filesystems without hard links.
      const path = join(work, 'search-' + limit + '.json');
      writeFileSync(path, JSON.stringify(bundle, null, 2) + '\n', {
        flag: 'wx',
      });
      assert.equal(replay(path).verified.receiptId, id);
      assert.equal(result.hits.length, limit === 1 ? 1 : 2);
      const cards = [];
      for (const { imageId, objectId, stateRoot } of result.hits) {
        assert.equal(stateRoot, pin.stateRoot);
        const card = await call('knolo_get', { imageId, objectId, stateRoot });
        cards.push(card.content);
      }
      const rule = cards.find((c) =>
        c.includes('One returned kit uses one distinct code')
      );
      const sale = cards.find((c) => c.includes('Sale K17'));
      if (!rule || !sale) {
        assert.equal(limit, 1);
        t.diagnostic('One hit verified. Missing evidence, no quote.');
        continue;
      }
      assert.equal(limit, 4);
      const { paid, total } = JSON.parse(sale.match(/^\{.*\}$/m)[0]);
      assert.equal(
        Object.values(paid).reduce((a, b) => a + b, 0),
        total
      );
      const choices = amounts(paid, ['A?', '?1']);
      assert.deepEqual(choices, [1933, 1934]);
      assert.deepEqual(amounts(paid, ['A1', '?1']), [1934]);
      assert.deepEqual(amounts(paid, ['A2', '?1']), [1933]);
      assert.deepEqual(amounts(paid, ['A?', 'A1']), [1933]);
      assert.deepEqual(amounts(paid, ['?1']), [967]);
      assert.deepEqual(amounts(paid, ['A1', 'A1']), []);
      t.diagnostic(
        'Both hits verified. Possible cents: ' +
          choices.join(' or ') +
          '. Read the digit on A?.'
      );
    }
  } finally {
    await client.close();
    await server.close();
  }
  if (process.argv.includes('--export')) {
    writeFileSync('skills.v5', readFileSync(image), { flag: 'wx' });
  }
});
