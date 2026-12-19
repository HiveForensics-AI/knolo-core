import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');

function runCli(args) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
  if ((result.status ?? 1) !== 0) {
    throw new Error(result.stderr || result.stdout || `knolo ${args[0]} failed`);
  }
  return result.stdout ?? '';
}

function searchOnce(configPath, query) {
  return new Promise((resolve, reject) => {
    const server = spawn(
      process.execPath,
      [path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs'), '--config', configPath],
      { stdio: ['pipe', 'pipe', 'inherit'] }
    );
    let buf = '';
    const send = (o) => server.stdin.write(JSON.stringify(o) + '\n');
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
          const text = message.result?.content?.[0]?.text ?? '';
          resolve(JSON.parse(text));
        }
      }
    });
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'pack-rfc9309', version: '1' },
      },
    });
  });
}

const dir = mkdtempSync(path.join(tmpdir(), 'knolo-rfc9309-'));
try {
  const built = spawnSync(
    process.execPath,
    [path.join(here, 'build.mjs'), '.'],
    { cwd: dir, encoding: 'utf8' }
  );
  if ((built.status ?? 1) !== 0) {
    throw new Error(built.stderr || 'build.mjs failed');
  }
  const { config } = JSON.parse(built.stdout);
  const pin = JSON.parse(readFileSync(path.join(here, 'pin.json'), 'utf8'));
  const [mount] = JSON.parse(readFileSync(config, 'utf8')).mounts;
  if (mount.sha256 !== pin.sha256 || mount.stateRoot !== pin.stateRoot) {
    throw new Error('Built robots.txt pack does not match pin.json');
  }

  const result = await searchOnce(config, 'which rule wins longest match');
  const hits = result.hits ?? [];
  const receiptId = result.receipts?.[0]?.receiptId;
  if (!hits.length) throw new Error('no hits for the matching note');
  if (!receiptId || !receiptId.startsWith('qr_')) {
    throw new Error(`no receipt id: ${receiptId}`);
  }

  const bundlePath = path.join(dir, 'bundle.json');
  runCli(['receipt', 'export', receiptId, '--config', config, '--out', bundlePath, '--redact']);

  const verify = JSON.parse(runCli(['receipt', 'verify', bundlePath, '--pack', path.join(dir, 'rfc9309.v5')]));
  if (verify.ok !== true || verify.decision !== 'allow' || verify.stateRoot !== pin.stateRoot) {
    throw new Error('receipt verify did not allow');
  }

  const cite = JSON.parse(runCli(['receipt', 'cite', bundlePath, '--pack', path.join(dir, 'rfc9309.v5')]));
  if (cite.version !== 'knolo-verified-answer-v1') {
    throw new Error('cite did not return a verified answer');
  }
  if (cite.pack.stateRoot !== verify.stateRoot || cite.pack.byteSha256 !== pin.sha256) {
    throw new Error('Cited pack does not match the verified pin');
  }
  console.log(JSON.stringify({ sha256: pin.sha256, stateRoot: verify.stateRoot, receiptId, integrity: verify.integrity, decision: verify.decision }));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
