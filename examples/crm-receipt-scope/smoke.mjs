import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = fileURLToPath(new URL('.', import.meta.url));
const box = join(here, '../../packages/box/bin/knolo-box.mjs');
const mcp = join(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const cli = join(here, '../../packages/cli/bin/knolo.mjs');
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));

// The host selects this pin from its own current account mapping, never from
// the receipt supplied by a caller. A valid citation can still be out of scope.
const samples = read(join(here, 'sample-output.json'));
const tmp = mkdtempSync(join(tmpdir(), 'knolo-crm-'));

function matchesAccount(citation, pin) {
  return (
    citation.pack.byteSha256 === pin.byteSha256 &&
    citation.pack.stateRoot === pin.stateRoot
  );
}

function run(bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    encoding: 'utf8',
    timeout: 30000,
    cwd: tmp,
    stdio: 'pipe',
  });
}

async function sample(name, expected) {
  const config = join(tmp, name + '.json');
  const output = join(tmp, name);
  writeFileSync(
    config,
    JSON.stringify({
      output,
      grokHome: tmp,
      scopes: {
        files: { roots: [join(here, name)] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  run(box, 'build', '--config', config);
  const shared = join(output, 'knolo-mcp-shared.json');
  const image = join(output, 'files.v5');
  const client = new Client({ name: 'crm-receipt-scope', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp, '--config', shared],
      })
    );
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'dispatch hold', limit: 3 },
    });
    assert.ok(!result.isError, JSON.stringify(result.content));
    const { hits, receipts } =
      result.structuredContent ?? JSON.parse(result.content[0].text);
    assert.equal(hits.length, 1);
    assert.ok(hits[0].excerpt.includes(expected), hits[0].excerpt);
    const id = receipts[0].receiptId;
    const bundle = join(output, 'query.json');
    run(
      cli,
      'receipt',
      'export',
      id,
      '--config',
      shared,
      '--redact',
      '--out',
      bundle
    );
    const verify = JSON.parse(
      run(cli, 'receipt', 'verify', bundle, '--pack', image)
    );
    assert.equal(verify.ok, true);
    assert.equal(verify.receiptId, id);
    assert.equal(verify.decision, 'allow');
    const citation = JSON.parse(
      run(cli, 'receipt', 'cite', bundle, '--pack', image)
    );
    assert.equal(verify.redactedCaller, true);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(
      citation.bundleSha256,
      'sha256-' +
        createHash('sha256').update(readFileSync(bundle)).digest('hex')
    );
    assert.deepEqual(citation.pack, samples[name].citation.pack);
    console.log(name, verify.integrity, citation.pack.byteSha256);
    return { image, bundle, citation };
  } finally {
    await client.close();
  }
}

try {
  const north = await sample('north-current', '48 hours');
  const previous = await sample('north-previous', '24 hours');
  const south = await sample('south-current', '72 hours');

  const currentPin = samples['north-current'].citation.pack;
  assert.equal(matchesAccount(north.citation, currentPin), true);
  for (const other of [previous, south]) {
    assert.equal(matchesAccount(other.citation, currentPin), false);
    // Unlike a valid receipt for a different context, replay against the
    // wrong image must fail inside the verifier itself.
    assert.throws(
      () => run(cli, 'receipt', 'verify', other.bundle, '--pack', north.image),
      (error) =>
        error.status === 1 &&
        /pack byte digest mismatch/i.test(error.stderr + error.stdout)
    );
  }
  console.log('Accepted current North only. Both cross-image replays failed.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
