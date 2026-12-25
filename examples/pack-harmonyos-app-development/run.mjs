import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModuleConfig } from './check-module.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');

function runCli(args, expectFailure = false) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (!expectFailure && (result.status ?? 1) !== 0) {
    throw new Error(
      result.stderr || result.stdout || `knolo ${args[0]} failed`
    );
  }
  return result;
}

function searchOnce(configPath, query) {
  return new Promise((resolve, reject) => {
    const server = spawn(
      process.execPath,
      [
        path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs'),
        '--config',
        configPath,
      ],
      { stdio: ['pipe', 'pipe', 'inherit'] }
    );
    let buf = '';
    const send = (message) =>
      server.stdin.write(`${JSON.stringify(message)}\n`);
    const timer = setTimeout(() => {
      server.kill();
      reject(new Error('knolo_search timed out'));
    }, 20000);
    server.stdout.on('data', (chunk) => {
      buf += chunk.toString();
      let index;
      while ((index = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, index);
        buf = buf.slice(index + 1);
        if (!line.trim()) continue;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.id === 1 && message.result) {
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: { name: 'knolo_search', arguments: { query, limit: 4 } },
          });
        } else if (message.id === 2) {
          clearTimeout(timer);
          server.kill();
          const payload =
            message.result?.structuredContent ??
            JSON.parse(message.result?.content?.[0]?.text ?? '{}');
          resolve(payload);
        }
      }
    });
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'pack-harmonyos-app-development', version: '1' },
      },
    });
  });
}

const dir = mkdtempSync(
  path.join(tmpdir(), 'knolo-harmonyos-app-development-')
);
try {
  const built = spawnSync(
    process.execPath,
    [path.join(here, 'build.mjs'), dir],
    {
      encoding: 'utf8',
    }
  );
  if ((built.status ?? 1) !== 0)
    throw new Error(built.stderr || 'build.mjs failed');
  const { config, image, sha256, stateRoot } = JSON.parse(built.stdout);

  const result = await searchOnce(
    config,
    'user-grant permission reason usedScene review rejection'
  );
  const hits = result.hits ?? [];
  const receiptId = result.receipts?.[0]?.receiptId ?? hits[0]?.receiptId;
  if (!hits.length) throw new Error('no hits for the permissions note');
  if (!hits.some((hit) => /permission|usedScene/.test(hit.excerpt))) {
    throw new Error(
      `unexpected hits: ${JSON.stringify(hits.map((hit) => hit.excerpt))}`
    );
  }
  if (!receiptId || !receiptId.startsWith('qr_')) {
    throw new Error(`no receipt id: ${receiptId}`);
  }

  const bundlePath = path.join(dir, 'bundle.json');
  runCli([
    'receipt',
    'export',
    receiptId,
    '--config',
    config,
    '--out',
    bundlePath,
    '--redact',
  ]);

  const verify = JSON.parse(
    runCli(['receipt', 'verify', bundlePath, '--pack', image]).stdout
  );
  if (verify.ok !== true || verify.decision !== 'allow') {
    throw new Error(`receipt verify did not allow: ${JSON.stringify(verify)}`);
  }
  if (verify.stateRoot !== stateRoot)
    throw new Error('verify state root does not match the pin');

  const cite = JSON.parse(
    runCli(['receipt', 'cite', bundlePath, '--pack', image]).stdout
  );
  if (cite.version !== 'knolo-verified-answer-v1') {
    throw new Error('cite did not return a verified answer');
  }
  if (cite.pack.stateRoot !== verify.stateRoot) {
    throw new Error('cite state root does not match verify');
  }

  // A one-byte change to the image must break verification.
  const tampered = Buffer.from(readFileSync(image));
  tampered[tampered.length - 1] ^= 0xff;
  const tamperedPath = path.join(dir, 'tampered.v5');
  writeFileSync(tamperedPath, tampered);
  const tamperedResult = runCli(
    ['receipt', 'verify', bundlePath, '--pack', tamperedPath],
    true
  );
  let tamperedOk = false;
  try {
    tamperedOk = JSON.parse(tamperedResult.stdout).ok === true;
  } catch {
    tamperedOk = false;
  }
  if ((tamperedResult.status ?? 0) === 0 && tamperedOk) {
    throw new Error('tampered image still verified');
  }

  // The checker that ships with the pack must agree with the notes on
  // the synthetic fixture: hand-counted declaration problems.
  const summary = checkModuleConfig(
    readFileSync(path.join(here, 'fixtures/module.json5'), 'utf8')
  );
  const expected = {
    moduleName: 'entry',
    moduleType: 'entry',
    deviceTypes: 2,
    abilities: 2,
    mainElementOk: true,
    missingSrcEntry: 1,
    permissions: 5,
    duplicatePermissions: ['ohos.permission.CAMERA'],
    malformedPermissionNames: 1,
    userGrantMissingReason: 1,
    userGrantMissingUsedScene: 0,
  };
  if (JSON.stringify(summary) !== JSON.stringify(expected)) {
    throw new Error(`checker summary drifted: ${JSON.stringify(summary)}`);
  }

  console.log(
    JSON.stringify({
      sha256,
      stateRoot: verify.stateRoot,
      receiptId,
      integrity: verify.integrity,
      decision: verify.decision,
      checker: summary,
    })
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
