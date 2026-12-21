import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const bin = join(here, '../../node_modules/@knolo');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const pins = json(join(here, 'pins.json'));
const routes = ['harbor', 'mill'];

function run(cwd, tool, ...args) {
  const file = tool === 'box' ? 'box/bin/knolo-box.mjs' : 'cli/bin/knolo.mjs';
  return execFileSync(process.execPath, [join(bin, file), ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 20000,
  });
}

function build(dir, revision) {
  mkdirSync(join(dir, 'cards'), { recursive: true });
  // Never index a working directory. Copy only the two named, public cards.
  for (const route of routes) {
    const source = join(here, 'rules', revision, route + '.txt');
    const text = readFileSync(source, 'utf8').replaceAll('\r\n', '\n');
    writeFileSync(join(dir, 'cards', route + '.txt'), text);
  }
  const config = {
    grokHome: '.',
    agentId: 'dbt',
    output: 'pack',
    scopes: {
      files: { roots: ['cards'] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  writeFileSync(join(dir, 'box.json'), JSON.stringify(config));
  run(dir, 'box', 'build', '--config', 'box.json');
  const { sha256, stateRoot } = json(join(dir, 'pack/pins.json')).scopes.files;
  assert.deepEqual(
    { sha256, stateRoot },
    pins[revision],
    revision + ' pin changed'
  );
  return join(dir, 'pack/knolo-mcp-shared.json');
}

function parseCard(route, text) {
  const rule =
    /^(Harbor|Mill) adds (\d{1,6}) cents when a parcel weighs (at least|more than) (\d{1,8}) g\.$/.exec(
      text
    );
  assert.ok(
    rule && rule[1].toLowerCase() === route,
    'Unexpected rate card for ' + route
  );
  return {
    fee_cents: Number(rule[2]),
    inclusive: Number(rule[3] === 'at least'),
    cutoff_g: Number(rule[4]),
  };
}

async function lookup(client, dir, revision, route, config) {
  const call = async (name, args) => {
    const res = await client.callTool({ name, arguments: args });
    assert.ok(!res.isError && res.structuredContent, name + ' failed');
    return res.structuredContent;
  };
  const { hits } = await call('knolo_search', { query: route, limit: 2 });
  assert.equal(hits.length, 1, 'Expected one rule for ' + route);
  const { imageId, stateRoot, objectId, receiptId } = hits[0];
  assert.equal(stateRoot, pins[revision].stateRoot);
  const { content } = await call('knolo_get', { imageId, stateRoot, objectId });
  assert.equal(content, hits[0].excerpt);

  const bundle = route + '.receipt.json';
  const receipt = (...args) => run(dir, 'cli', 'receipt', ...args);
  receipt('export', receiptId, '--config', config, '--out', bundle);
  const check = (op) => receipt(op, bundle, '--pack', 'pack/files.v5');
  const report = JSON.parse(check('verify'));
  assert.ok(report.ok && report.integrity === 'record-and-replay');
  assert.equal(report.decision, 'allow');
  assert.equal(report.receiptId, receiptId);
  const record = json(join(dir, bundle)).receipt;
  assert.equal(record.query, route);
  assert.deepEqual(
    record.returned.map((r) => r.objectId),
    [objectId]
  );
  const cite = JSON.parse(check('cite'));
  assert.deepEqual(cite.pack, { byteSha256: pins[revision].sha256, stateRoot });
  writeFileSync(
    join(dir, route + '.verify.json'),
    JSON.stringify(report, null, 2) + '\n'
  );
  writeFileSync(
    join(dir, route + '.cite.json'),
    JSON.stringify(cite, null, 2) + '\n'
  );

  const parts = content.split('\n\n');
  assert.equal(parts.length, 2, 'Expected one paragraph');
  const [header, body] = parts;
  assert.equal(header.split('\n')[0], 'source: cards/' + route + '.txt');
  return {
    revision,
    route,
    ...parseCard(route, body),
    receipt_id: receiptId,
    bundle_sha256: cite.bundleSha256,
  };
}

export async function collect(out, revision) {
  const dir = join(out, revision);
  const config = build(dir, revision);
  if (revision === 'new') {
    // This receipt came from CLI 6.2.11. Replay it against a fresh build.
    const sample = join(here, 'proof/harbor.receipt.json');
    for (const op of ['verify', 'cite']) {
      const result = JSON.parse(
        run(dir, 'cli', 'receipt', op, sample, '--pack', 'pack/files.v5')
      );
      assert.deepEqual(
        result,
        json(join(here, 'proof/harbor.' + op + '.json'))
      );
    }
  }
  const client = new Client({ name: 'dbt-duckdb', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(bin, 'mcp/bin/knolo-mcp.mjs'), '--config', config],
    cwd: dir,
  });
  try {
    await client.connect(transport);
    const rows = [];
    for (const route of routes)
      rows.push(await lookup(client, dir, revision, route, config));
    return rows;
  } finally {
    await client.close();
  }
}
