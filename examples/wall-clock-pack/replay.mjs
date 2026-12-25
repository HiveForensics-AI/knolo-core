import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBox, defaultBoxConfig, exportBox } from '@knolo/box';
import { createKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { readSchedule, resolveSlot } from './clock.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const cli = join(here, '../../packages/cli/bin/knolo.mjs');
const saved = join(here, 'verification');
const query = 'local appointment';
const example = ['Australia/Lord_Howe', '2025-04-06T01:45'];
const args = process.argv.slice(2);
if (
  args[0] === '--save' ? args.length !== 2 : ![0, 2, 3].includes(args.length)
) {
  throw new Error(
    'Usage: node replay.mjs [zone local-minute [UTC-choice] | --save new-directory]'
  );
}

function receipt(...args) {
  return JSON.parse(
    execFileSync(process.execPath, [cli, 'receipt', ...args], {
      encoding: 'utf8',
    })
  );
}

async function call(client, name, args) {
  const reply = await client.callTool({ name, arguments: args });
  assert.ok(!reply.isError, JSON.stringify(reply.content));
  return reply.structuredContent;
}

async function replay(client, file, pack, pin) {
  const raw = readFileSync(file);
  const { receipt: record } = JSON.parse(raw);
  const report = receipt('verify', file, '--pack', pack);
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.redactedCaller, true);
  assert.equal(report.receiptId, record.receiptId);
  assert.equal(report.byteSha256, pin.sha256);
  assert.equal(report.stateRoot, pin.stateRoot);
  const cite = receipt('cite', file, '--pack', pack);
  assert.equal(
    cite.bundleSha256,
    'sha256-' + createHash('sha256').update(raw).digest('hex')
  );
  assert.deepEqual(cite.pack, {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
  });

  assert.equal(record.query, query);
  assert.equal(record.queryResult.hits.length, 3);
  const chunks = [];
  for (const { objectId } of record.queryResult.hits) {
    const { content } = await call(client, 'knolo_get', {
      imageId: record.imageId,
      stateRoot: report.stateRoot,
      objectId,
    });
    chunks.push({ objectId, content });
  }
  const rows = readSchedule(chunks);
  assert.equal(rows.size, 24);
  return { rows, report, cite };
}

async function run(tmp) {
  const box = defaultBoxConfig({}, tmp);
  box.scopes.skills.roots = [join(here, 'skills')];
  await buildBox(box);
  const exported = await exportBox({
    config: box,
    out: join(tmp, 'share'),
    scopes: ['skills'],
    license: 'Apache-2.0',
  });
  assert.ok(exported.ok, JSON.stringify(exported.findings));
  const [{ path: pack, sha256, stateRoot }] = exported.images;
  const pin = { sha256, stateRoot };
  const config = {
    agentId: 'calendar',
    auditDir: join(tmp, 'audit'),
    mounts: [
      {
        id: 'skills',
        path: pack,
        ...pin,
        policyPath: join(box.output, 'policy.json'),
        agents: ['calendar'],
        principal: 'box:reader',
      },
    ],
  };
  mkdirSync(config.auditDir);
  const configPath = join(tmp, 'mcp.json');
  writeFileSync(configPath, JSON.stringify(config));
  const { server } = await createKnoloMcp(config);
  const client = new Client({ name: 'wall-clock-pack', version: '1.0.0' });
  const [local, remote] = InMemoryTransport.createLinkedPair();

  try {
    await Promise.all([client.connect(local), server.connect(remote)]);
    const search = await call(client, 'knolo_search', { query, limit: 3 });
    const liveFile = join(tmp, 'search.receipt.json');
    receipt(
      'export',
      search.receipts[0].receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      liveFile
    );
    const live = await replay(client, liveFile, pack, pin);
    if (args[0] === '--save') {
      mkdirSync(args[1]);
      copyFileSync(pack, join(args[1], 'skills.v5'));
      copyFileSync(liveFile, join(args[1], 'search.receipt.json'));
      console.log(
        JSON.stringify({ verify: live.report, cite: live.cite }, null, 2)
      );
      return;
    }

    const image = join(saved, 'skills.v5');
    assert.ok(
      readFileSync(image).equals(readFileSync(pack)),
      'Rebuilt image differs'
    );
    const frozen = await replay(
      client,
      join(saved, 'search.receipt.json'),
      image,
      pin
    );
    assert.deepEqual(frozen.rows, live.rows);
    const answer = resolveSlot(frozen.rows, ...(args.length ? args : example));
    console.log(
      JSON.stringify(
        { answer, verify: frozen.report, cite: frozen.cite },
        null,
        2
      )
    );
  } finally {
    await client.close();
    await server.close();
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'knolo-wall-clock-'));
try {
  await run(tmp);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
