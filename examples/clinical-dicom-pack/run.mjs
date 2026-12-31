import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cli = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');

function runCli(args, cwd, expectSuccess = true) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
  });
  const code = result.status ?? 1;
  if (expectSuccess && code !== 0) {
    throw new Error(
      result.stderr || result.stdout || `knolo ${args.join(' ')} failed`
    );
  }
  if (!expectSuccess && code === 0) {
    throw new Error(`Expected failure for: knolo ${args.join(' ')}`);
  }
  return (result.stdout ?? '').trim();
}

const dir = mkdtempSync(path.join(tmpdir(), 'knolo-clinical-dicom-'));
try {
  const deidBytes = readFileSync(
    path.join(here, 'sources/dicom-deid-policy.md')
  );
  const quantBytes = readFileSync(
    path.join(here, 'sources/edge-quantization-gates.md')
  );

  const policy = {
    version: 1,
    default: 'allow',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'clinical-reviewer',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'clinical-reviewer',
        kind: 'chunk',
      },
    ],
  };

  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: deidBytes,
        meta: { namespace: 'dicom-deid', source: 'dicom-deid-policy.md' },
      },
      {
        kind: 'chunk',
        bytes: quantBytes,
        meta: {
          namespace: 'edge-quant',
          source: 'edge-quantization-gates.md',
        },
      },
    ],
  });

  const imagePath = path.join(dir, 'clinical-dicom.v5');
  const auditDir = path.join(dir, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(imagePath, image.bytes);

  const byteSha256 = createHash('sha256').update(image.bytes).digest('hex');

  const policyPath = path.join(dir, 'policy.json');
  writeFileSync(policyPath, `${JSON.stringify(policy, null, 2)}\n`);

  const mcpConfigPath = path.join(dir, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'mcp',
        auditDir,
        mounts: [
          {
            id: 'clinical-dicom-pack',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['mcp'],
            principal: 'clinical-reviewer',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const rpcRequests = [
    JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'clinical-dicom-pack', version: '1.0.0' },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
      params: {},
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { query: 'BurnedInAnnotation', limit: 2 },
      },
    }),
  ].join('\n') + '\n';

  const searchReply = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
      cwd: dir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    let replyMsg = null;
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      for (const line of stdout.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id === 2 && !replyMsg) {
            replyMsg = msg;
            child.stdin.end();
          }
        } catch {
          // incomplete line
        }
      }
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code !== 0) reject(new Error(stderr || `knolo-mcp exited ${code}`));
      else if (!replyMsg) reject(new Error('knolo-mcp exited without search reply'));
      else resolve(replyMsg);
    });
    child.stdin.write(rpcRequests);
  });
  const queryResult = JSON.parse(searchReply.result.content[0].text);
  if (!queryResult.hits?.length) {
    throw new Error('Expected hit for BurnedInAnnotation');
  }
  const receiptId = queryResult.receipts?.[0]?.receiptId;
  if (!receiptId || !receiptId.startsWith('qr_')) {
    throw new Error(`Missing qr_ receiptId: ${JSON.stringify(queryResult)}`);
  }
  const bundlePath = path.join(dir, 'clinical-bundle.json');

  runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--out',
      bundlePath,
    ],
    dir
  );

  const verifiedOut = runCli(
    ['receipt', 'verify', bundlePath, '--pack', imagePath],
    dir
  );

  const cited = JSON.parse(
    runCli(['receipt', 'cite', bundlePath, '--pack', imagePath], dir)
  );
  if (cited.version !== 'knolo-verified-answer-v1') {
    throw new Error(`Unexpected cite version: ${JSON.stringify(cited)}`);
  }

  const tamperedPath = path.join(dir, 'tampered-bundle.json');
  const tampered = JSON.parse(readFileSync(bundlePath, 'utf8'));
  const first = tampered.pack.byteSha256[0];
  tampered.pack.byteSha256 =
    (first === 'a' ? 'b' : 'a') + tampered.pack.byteSha256.slice(1);
  writeFileSync(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`);
  runCli(['receipt', 'verify', tamperedPath, '--pack', imagePath], dir, false);

  process.stdout.write(
    `${JSON.stringify(
      {
        pack: 'clinical-dicom-pack',
        sha256: `sha256-${byteSha256}`,
        stateRoot: image.stateRoot,
        receiptId,
        verifyOutput: verifiedOut,
        citedVersion: cited.version,
        tamperedRejected: true,
      },
      null,
      2
    )}\n`
  );
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
}
