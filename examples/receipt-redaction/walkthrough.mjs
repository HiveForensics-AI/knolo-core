import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const coreDist = path.join(repoRoot, 'packages/core/dist/index.js');

for (const required of [mcpBin, cliBin, coreDist]) {
  if (!existsSync(required)) {
    console.error(`Missing build artifact: ${required}. Run npm run build --workspace @knolo/core --workspace @knolo/cli --workspace @knolo/mcp first.`);
    process.exit(1);
  }
}

const core = await import(pathToFileURL(coreDist).href);

function runMcpSearch(configPath, query) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    const pending = new Map();
    let nextId = 1;

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          entry.resolve(msg.result);
        }
      }
    });

    function request(method, params = {}) {
      const id = nextId++;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`Timed out waiting for ${method} (stderr: ${stderr})`));
        }, 10000);
        pending.set(id, { resolve: res, reject: rej, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    }

    function notify(method, params = {}) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    }

    (async () => {
      try {
        await request('initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'receipt-redaction-walkthrough', version: '1.0.0' },
        });
        notify('notifications/initialized');
        const res = await request('tools/call', {
          name: 'knolo_search',
          arguments: { query, limit: 3 },
        });
        if (res.isError) {
          throw new Error(`knolo_search failed: ${JSON.stringify(res)}`);
        }
        const textBlock = (res.content || []).find((c) => c.type === 'text')?.text || '';
        const payload = res.structuredContent || JSON.parse(textBlock);
        resolve(payload);
      } catch (err) {
        reject(err);
      } finally {
        rl.close();
        child.kill();
      }
    })();
  });
}

const workDir = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-redaction-'));

try {
  const policyPath = path.join(workDir, 'policy.json');
  const packPath = path.join(workDir, 'pack.v5');
  const auditDir = path.join(workDir, 'audit');
  const configPath = path.join(workDir, 'knolo-mcp.json');
  const bundlePath = path.join(workDir, 'shareable.receipt.json');
  const tamperedPath = path.join(workDir, 'tampered-hidden-query.receipt.json');

  await mkdir(auditDir, { recursive: true });

  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal: 'agent:analyst', kind: 'chunk' },
      { effect: 'allow', action: 'read', principal: 'agent:analyst', kind: 'chunk' },
    ],
  };
  await writeFile(policyPath, JSON.stringify(policy, null, 2));

  const image = core.createKnowledgeImageV5({
    actor: 'receipt-redaction-example',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Refund window is 30 calendar days from delivery for unopened items.'),
        meta: { path: 'policies/refunds.md' },
      },
    ],
  });
  await writeFile(packPath, image.bytes);
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');

  const config = {
    auditDir,
    mounts: [
      {
        id: 'refunds',
        path: packPath,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'agent:analyst',
      },
    ],
  };
  await writeFile(configPath, JSON.stringify(config, null, 2));

  // 1. Run local knolo_search
  const searchPayload = await runMcpSearch(configPath, 'refund window');
  const receiptId = searchPayload.hits?.[0]?.receiptId || searchPayload.receiptId;
  assert.ok(receiptId, `Expected receiptId from knolo_search, got: ${JSON.stringify(searchPayload)}`);

  // 2. Export redacted bundle (--redact)
  const exp = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'export', receiptId, '--config', configPath, '--redact', '--out', bundlePath],
    { encoding: 'utf8' }
  );
  assert.equal(exp.status, 0, `receipt export failed: ${exp.stderr}`);

  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.deepEqual(bundle.redacted, { caller: true });
  assert.equal(bundle.receipt.caller, undefined, 'caller must be omitted when redacted');
  assert.equal(bundle.receipt.recordDigest, undefined, 'recordDigest must be omitted when redacted');
  assert.equal(bundle.receipt.query, 'refund window', 'query text must be retained');
  assert.ok(bundle.receipt.queryResult?.plan, 'queryResult.plan must be retained');

  // 3. Verify redacted bundle passes offline
  const ver = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', packPath],
    { encoding: 'utf8' }
  );
  assert.equal(ver.status, 0, `receipt verify failed on redacted bundle: ${ver.stderr}`);

  // 4. Fail closed if someone tries to hide the query
  const tampered = structuredClone(bundle);
  tampered.receipt.query = '[REDACTED]';
  await writeFile(tamperedPath, JSON.stringify(tampered, null, 2));

  const failVer = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', tamperedPath, '--pack', packPath],
    { encoding: 'utf8' }
  );
  assert.notEqual(failVer.status, 0, 'receipt verify must fail closed when query is hidden');

  console.log(
    JSON.stringify({
      ok: true,
      receiptId,
      redacted: bundle.redacted,
      callerOmitted: bundle.receipt.caller === undefined,
      queryRetained: bundle.receipt.query === 'refund window',
      verified: true,
      hiddenQueryRejected: true,
    })
  );
} finally {
  await rm(workDir, { recursive: true, force: true });
}
