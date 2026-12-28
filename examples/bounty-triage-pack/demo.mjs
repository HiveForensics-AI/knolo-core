// Lane 3 demo: build the bounty-triage Knowledge Image, mount it with the
// read-only @knolo/mcp stdio server, answer a query, then prove the answer with
// the portable receipt workflow (export -> verify -> cite) from @knolo/cli.
// Everything is local: no model call, no registry, no network.
// Usage: node examples/bounty-triage-pack/demo.mjs   (from the repository root)
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

// 1. Rebuild the image and pins from docs/.
const prep = spawnSync(process.execPath, [path.join(here, 'prepare.mjs')], {
  cwd: repoRoot,
  encoding: 'utf8',
});
assert.equal(prep.status, 0, `prepare.mjs failed: ${prep.stderr}`);
const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));
const imagePath = path.join(here, 'bounty-triage.v5');
const policyPath = path.join(here, 'policy.json');

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-bounty-triage-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });

  // 2. Mount the pinned image and query it over MCP stdio.
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'demo',
        auditDir,
        mounts: [
          {
            id: 'bounty-triage',
            path: imagePath,
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath,
            agents: ['demo'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(`Timed out waiting for id=${id}. stderr=${stderrBuf}`));
        }
      }, 20);
    });

  let receiptId;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'bounty-triage-demo', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: {
          imageId: 'bounty-triage',
          query: 'payment verification before starting work',
          limit: 3,
        },
      },
    });
    const searchResp = await waitForId(2);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(searchText, /qr_[a-f0-9]{24}/, 'search must return a qr_ receipt');
    assert.match(
      searchText,
      /Payment Verification SOP/,
      'search must surface the payment SOP chunk'
    );
    receiptId = searchText.match(/qr_[a-f0-9]{24}/)[0];
  } finally {
    child.stdin.end();
    child.kill();
  }

  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.ok(auditFiles.includes(`${receiptId}.json`), 'receipt must be in auditDir');

  // 3. Portable receipt workflow: export -> verify -> cite.
  const bundlePath = path.join(tmpRoot, 'bundle.json');
  const run = (args) => {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, `knolo ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout;
  };

  run(['receipt', 'export', receiptId, '--config', configPath, '--policy', policyPath, '--out', bundlePath]);

  const verifyOut = run(['receipt', 'verify', bundlePath, '--pack', imagePath]);
  assert.match(verifyOut, /"decision":\s*"allow"/, 'verify must allow the receipt');

  const citationPath = path.join(tmpRoot, 'citation.json');
  run(['receipt', 'cite', bundlePath, '--pack', imagePath, '--out', citationPath]);
  const citation = JSON.parse(await readFile(citationPath, 'utf8'));
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.equal(citation.pack?.byteSha256, pins.sha256, 'cite must pin the image sha256');
  assert.equal(citation.pack?.stateRoot, pins.stateRoot, 'cite must pin the stateRoot');

  console.log(
    JSON.stringify(
      {
        ok: true,
        pack: 'bounty-triage',
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        receipt: receiptId,
        citation: citation.version,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
