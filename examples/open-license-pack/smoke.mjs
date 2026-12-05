import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

function jsonLines(text) {
  return text
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line));
}

function waitFor(read, ready, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      const found = read().find(ready);
      if (found) {
        clearInterval(timer);
        resolve(found);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timed out waiting for the server'));
      }
    }, 25);
  });
}

async function searchOnce(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'open-license-pack-smoke', version: '0.0.0' },
      },
    });
    const initialized = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 1,
      90000
    );
    assert.equal(initialized.result.serverInfo.name, 'knolo');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'contour lines', limit: 4 },
      },
    });
    const searched = await waitFor(
      () => jsonLines(stdout),
      (message) => message.id === 2,
      20000
    );
    assert.notEqual(searched.result.isError, true);
    return searched.result.structuredContent;
  } catch (error) {
    process.stderr.write(stderr);
    throw error;
  } finally {
    child.stdin.end();
    child.kill();
  }
}

test('the open-license pack builds to the recorded pin and cites a receipt', async () => {
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-open-pack-'));
  try {
    // Build from the openly licensed sources.
    const built = await run(process.execPath, [
      path.join(here, 'build.mjs'),
      work,
    ]);
    assert.equal(built.code, 0, built.stderr);
    const info = JSON.parse(built.stdout);

    // The README records the pin. A fresh build must reproduce it exactly,
    // or the recorded sha256 and stateRoot have drifted from the sources.
    const readme = await readFile(path.join(here, 'README.md'), 'utf8');
    const recordedSha = readme.match(/- sha256: `([0-9a-f]{64})`/);
    const recordedRoot = readme.match(/- stateRoot: `(sha256-[0-9a-f]{64})`/);
    assert.ok(recordedSha, 'README does not record a sha256');
    assert.ok(recordedRoot, 'README does not record a stateRoot');
    assert.equal(info.sha256, recordedSha[1]);
    assert.equal(info.stateRoot, recordedRoot[1]);

    // Search the pack through the MCP server and keep the receipt.
    const body = await searchOnce(info.config);
    assert.ok(body.hits.length >= 1);
    assert.ok(
      body.hits.some((hit) => /Contour lines join points/.test(hit.excerpt)),
      'the contour-lines chunk is among the hits'
    );
    assert.equal(body.receipts.length, 1);
    const receiptId = body.receipts[0].receiptId;
    assert.match(receiptId, /^qr_/);

    // Export, verify, and cite the receipt against the shipped image.
    const bundlePath = path.join(work, 'bundle.json');
    const exported = await run(process.execPath, [
      cliBin,
      'receipt',
      'export',
      receiptId,
      '--config',
      info.config,
      '--out',
      bundlePath,
    ]);
    assert.equal(exported.code, 0, exported.stderr);

    const verified = await run(process.execPath, [
      cliBin,
      'receipt',
      'verify',
      bundlePath,
      '--pack',
      info.image,
    ]);
    assert.equal(verified.code, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).ok, true);

    const cited = await run(process.execPath, [
      cliBin,
      'receipt',
      'cite',
      bundlePath,
      '--pack',
      info.image,
    ]);
    assert.equal(cited.code, 0, cited.stderr);
    const answer = JSON.parse(cited.stdout);
    assert.equal(answer.version, 'knolo-verified-answer-v1');
    assert.equal(answer.pack.byteSha256, info.sha256);
    assert.equal(answer.pack.stateRoot, info.stateRoot);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
