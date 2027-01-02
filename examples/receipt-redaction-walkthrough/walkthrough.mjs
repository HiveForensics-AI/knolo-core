#!/usr/bin/env node
/**
 * Search-to-share receipt walkthrough with caller redaction.
 *
 * Steps:
 *
 *   1. Start a local read-only `knolo-mcp` server on the pinned
 *      `examples/glama/demo.v5` image.
 *   2. Call `knolo_search` over stdio and keep the receipt id it returns.
 *   3. Export the query receipt with `knolo receipt export --redact`. That
 *      omits `caller` and `recordDigest`, but keeps the query text and the
 *      query plan that proves what was searched.
 *   4. Verify the bundle offline against the image with
 *      `knolo receipt verify --pack`.
 *   5. Show that hiding the query text fails closed.
 *
 * A receipt is an integrity check. It does not mean a claim is proven.
 * If the question is private, do not share the receipt: `--redact` does not
 * remove the query text.
 *
 * Prerequisites in the repository root:
 *
 *   npm install
 *   npm run build --workspace @knolo/core
 *   npm run build --workspace @knolo/mcp
 *
 * Run:
 *
 *   node examples/receipt-redaction-walkthrough/walkthrough.mjs
 *
 * Runs on macOS, Linux and Windows: it shells out to `node` only.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const imagePath = path.join(glamaDir, 'demo.v5');
const pinsPath = path.join(glamaDir, 'pins.json');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const QUERY = 'refunds';
const IMAGE_ID = 'glama-demo';

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function decodeUtf8(bytes, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8.`);
  }
}

async function readJsonFile(file, label) {
  const text = decodeUtf8(await readFile(file), label);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} is not valid JSON.`);
  }
}

function runNode(script, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: repoRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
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
    child.on('exit', (code, signal) => {
      resolve({ code, signal, stdout, stderr });
    });
  });
}

async function mustRun(label, script, args, env = process.env) {
  const result = await runNode(script, args, env);
  if (result.code !== 0) {
    throw new Error(
      `${label} failed with exit ${result.code}\n${result.stderr || result.stdout}`
    );
  }
  return result;
}

/** A deliberately small MCP stdio client: initialize, then call one tool. */
function startMcpServer(configPath) {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    env: process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const messages = [];
  let buffer = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) messages.push(JSON.parse(line));
    }
  });
  const exited = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      resolve({ code, signal });
    });
  });
  const send = (message) => {
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };
  return { child, messages, send, exited, stderr: () => stderr };
}

async function stopMcpServer(session) {
  if (!session || session.child.exitCode !== null) return;
  session.child.stdin.end();
  session.child.kill();
  await Promise.race([session.exited, delay(2_000)]);
}

async function waitForId(session, id, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = session.messages.find((message) => message.id === id);
    if (found) return found;
    if (session.child.exitCode !== null) {
      throw new Error(
        `MCP server exited with ${session.child.exitCode}: ${session.stderr()}`
      );
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for MCP response id ${id}.`);
    }
    await delay(25);
  }
}

async function callTool(session, id, name, args) {
  session.send({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
  const response = await waitForId(session, id);
  if (response.error) {
    throw new Error(`${name} failed: ${JSON.stringify(response.error)}`);
  }
  const payload = response.result?.structuredContent ?? response.result;
  if (response.result?.isError) {
    throw new Error(`${name} returned an error: ${JSON.stringify(payload)}`);
  }
  return payload;
}

/**
 * Run a local `knolo_search`, export the query receipt with `--redact`, and
 * verify that bundle offline. The caller owns `cleanup()`.
 */
async function searchExportAndVerify() {
  const pins = await readJsonFile(pinsPath, 'examples/glama/pins.json');
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-redact-'));
  const auditDir = path.join(work, 'audit');
  let session;
  const cleanup = async () => {
    await stopMcpServer(session);
    await rm(work, { recursive: true, force: true });
  };
  try {
    await mkdir(auditDir, { recursive: true });
    const config = {
      agentId: 'walkthrough',
      auditDir,
      mounts: [
        {
          id: IMAGE_ID,
          path: imagePath,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['walkthrough'],
          principal: 'mcp:reader',
        },
      ],
    };
    const configPath = path.join(work, 'knolo-mcp.json');
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

    session = startMcpServer(configPath);
    session.send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'knolo-receipt-walkthrough', version: '0.0.0' },
      },
    });
    const initialized = await waitForId(session, 1);
    assert.equal(initialized.result.protocolVersion, '2025-11-25');
    session.send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    const search = await callTool(session, 2, 'knolo_search', {
      query: QUERY,
      imageIds: [IMAGE_ID],
      limit: 3,
    });
    assert.equal(search.receipts.length, 1, 'expected one query receipt');
    assert.ok(search.hits.length > 0, 'expected the query to return hits');
    const receiptId = search.receipts[0].receiptId;

    const bundlePath = path.join(work, 'redacted.receipt.json');
    await mustRun('knolo receipt export', cliBin, [
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      bundlePath,
    ]);
    const bundle = await readJsonFile(bundlePath, 'Exported receipt bundle');

    const verified = await mustRun('knolo receipt verify', cliBin, [
      'receipt',
      'verify',
      bundlePath,
      '--pack',
      imagePath,
    ]);
    const report = JSON.parse(verified.stdout);
    await stopMcpServer(session);
    session = null;

    return { work, bundlePath, bundle, report, query: QUERY };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

test('search, export a caller-redacted receipt, and verify the bundle', async () => {
  const result = await searchExportAndVerify();
  try {
    const { bundle, bundlePath, report } = result;
    assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
    assert.equal(bundle.type, 'openclaw-knolo-query-v1');
    assert.deepEqual(bundle.redacted, { caller: true });
    assert.equal(
      Object.hasOwn(bundle.receipt, 'caller'),
      false,
      '--redact must omit caller'
    );
    assert.equal(
      Object.hasOwn(bundle.receipt, 'recordDigest'),
      false,
      '--redact must omit recordDigest'
    );
    assert.equal(
      bundle.receipt.query,
      QUERY,
      '--redact must retain the query text'
    );
    const terms = bundle.receipt.queryResult?.plan?.textQuery?.terms ?? [];
    assert.ok(
      terms.some((term) => QUERY.includes(term.text)),
      'the query plan must stay in the bundle'
    );

    assert.equal(report.ok, true);
    assert.equal(report.redactedCaller, true);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(report.decision, 'allow');

    console.log(
      JSON.stringify(
        {
          ok: true,
          receiptId: bundle.receipt.receiptId,
          bundle: path.basename(bundlePath),
          redactedCaller: report.redactedCaller,
          queryRetained: bundle.receipt.query === QUERY,
          decision: report.decision,
        },
        null,
        2
      )
    );
  } finally {
    await rm(result.work, { recursive: true, force: true });
  }
});

test('hiding the query text fails closed', async () => {
  const result = await searchExportAndVerify();
  try {
    const tampered = structuredClone(result.bundle);
    tampered.receipt.query = '[redacted]';
    const tamperedPath = path.join(result.work, 'hidden.receipt.json');
    await writeFile(
      tamperedPath,
      `${JSON.stringify(tampered, null, 2)}\n`,
      'utf8'
    );

    const verified = await runNode(cliBin, [
      'receipt',
      'verify',
      tamperedPath,
      '--pack',
      imagePath,
    ]);
    assert.notEqual(
      verified.code,
      0,
      'a bundle that hides the query text must fail closed'
    );
    const output = `${verified.stderr}${verified.stdout}`;
    assert.match(output, /query text does not match its plan/i);
    assert.equal(verified.stdout.includes('"ok": true'), false);

    console.log(
      JSON.stringify(
        {
          ok: true,
          hiddenQueryFailedClosed: true,
          exitCode: verified.code,
        },
        null,
        2
      )
    );
  } finally {
    await rm(result.work, { recursive: true, force: true });
  }
});
