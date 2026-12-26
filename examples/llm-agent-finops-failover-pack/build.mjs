// Rebuild the LLM Agent FinOps & Failover two-pack Knowledge Images, compose
// and attest the derived policy citing the upstream invariants, and generate
// verified sample receipt artifacts under verification/.
// Usage: node examples/llm-agent-finops-failover-pack/build.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');

const work = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-pack-builder-agent-finops-')
);
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

function run(bin, args, envExtra = {}) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...envExtra },
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) {
    throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
  }
  return result.stdout;
}

function runRaw(bin, args) {
  return spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function buildScopePack(name) {
  const publisher = path.join(work, `publisher-${name}`);
  const managed = path.join(publisher, 'managed-skills');
  const exportDir = path.join(work, `export-${name}`);
  const configPath = path.join(publisher, 'box.config.json');
  const skillsDir = path.join(here, 'skills', name);
  mkdirSync(managed, { recursive: true });
  mkdirSync(exportDir, { recursive: true });

  const env = { HOME: publisher, USERPROFILE: publisher };
  run(
    boxBin,
    [
      'init',
      '--config',
      configPath,
      '--skills',
      skillsDir,
      '--managed-skills',
      managed,
      '--agent',
      `publisher-${name}`,
    ],
    env
  );
  run(boxBin, ['build', '--config', configPath], env);
  run(boxBin, ['status', '--config', configPath], env);

  const builtImage = path.join(publisher, '.knolo/box/skills.v5');
  run(cliBin, ['verify', builtImage], env);
  run(
    boxBin,
    [
      'export',
      '--config',
      configPath,
      '--out',
      exportDir,
      '--license',
      'Apache-2.0',
    ],
    env
  );

  const pins = JSON.parse(
    readFileSync(path.join(publisher, '.knolo/box/pins.json'), 'utf8')
  );
  const policyPath = path.join(publisher, '.knolo/box/policy.json');
  const exportReport = JSON.parse(
    readFileSync(path.join(exportDir, 'export-report.json'), 'utf8')
  );
  const outImage = path.join(verifyDir, `${name}.v5`);
  copyFileSync(path.join(exportDir, 'skills.v5'), outImage);

  const sha256 = createHash('sha256')
    .update(readFileSync(outImage))
    .digest('hex');
  assert.equal(sha256, pins.scopes.skills.sha256, `${name} sha256 pin`);

  return {
    name,
    imagePath: outImage,
    sha256,
    stateRoot: pins.scopes.skills.stateRoot,
    policyPath,
    exportReport,
  };
}

mkdirSync(verifyDir, { recursive: true });

const upstream = buildScopePack('upstream');
const derived = buildScopePack('derived');

copyFileSync(upstream.policyPath, path.join(verifyDir, 'policy.upstream.json'));
copyFileSync(derived.policyPath, path.join(verifyDir, 'policy.derived.json'));

// Compose derived pack citing upstream pack and create a local citation attestation.
const membersPath = path.join(work, 'members.json');
const compositionDir = path.join(work, 'composition');
writeFileSync(
  membersPath,
  `${JSON.stringify(
    {
      format: 'composition-members-1',
      version: 1,
      members: [
        {
          alias: 'upstream-finops-invariants',
          kind: 'v5-image',
          path: upstream.imagePath,
        },
      ],
    },
    null,
    2
  )}\n`
);

run(cliBin, [
  'compose',
  'create',
  '--members',
  membersPath,
  '--host',
  derived.imagePath,
  '--out',
  compositionDir,
]);

const composeVerifyOut = run(cliBin, ['compose', 'verify', compositionDir]);
const compositionJson = JSON.parse(
  readFileSync(path.join(compositionDir, 'composition.json'), 'utf8')
);
const compositionRoot = compositionJson.compositionRoot;
assert.match(compositionRoot ?? '', /^sha256-[a-f0-9]{64}$/);

const attestationPath = path.join(compositionDir, 'attestation.json');
run(cliBin, [
  'attest',
  'create',
  '--composition',
  compositionDir,
  '--subject',
  'composition',
  '--statement',
  'cited',
  '--out',
  attestationPath,
]);
const attestVerifyOut = run(cliBin, [
  'attest',
  'verify',
  attestationPath,
  '--composition',
  compositionDir,
]);

writeFileSync(
  path.join(verifyDir, 'compose-attest.json'),
  `${JSON.stringify(
    {
      compositionRoot,
      hostStateRoot: derived.stateRoot,
      upstreamStateRoot: upstream.stateRoot,
      statement: 'cited',
      composeVerifyOutput: composeVerifyOut.trim(),
      attestVerifyOutput: attestVerifyOut.trim(),
    },
    null,
    2
  )}\n`
);

// Record deterministic relative pins and export summary.
writeFileSync(
  path.join(verifyDir, 'pins.json'),
  `${JSON.stringify(
    {
      format: 'llm-agent-finops-failover-pins-1',
      license: 'Apache-2.0',
      packs: {
        upstream: {
          path: 'verification/upstream.v5',
          policyPath: 'verification/policy.upstream.json',
          sha256: upstream.sha256,
          stateRoot: upstream.stateRoot,
        },
        derived: {
          path: 'verification/derived.v5',
          policyPath: 'verification/policy.derived.json',
          sha256: derived.sha256,
          stateRoot: derived.stateRoot,
        },
      },
      composition: {
        memberAlias: 'upstream-finops-invariants',
        statement: 'cited',
        compositionRoot,
      },
    },
    null,
    2
  )}\n`
);

const exportSummary = {
  license: 'Apache-2.0',
  images: [
    {
      scope: 'upstream',
      path: 'verification/upstream.v5',
      sha256: upstream.sha256,
      stateRoot: upstream.stateRoot,
      privateExcluded: true,
    },
    {
      scope: 'derived',
      path: 'verification/derived.v5',
      sha256: derived.sha256,
      stateRoot: derived.stateRoot,
      privateExcluded: true,
    },
  ],
};
writeFileSync(
  path.join(verifyDir, 'export-report.json'),
  `${JSON.stringify(exportSummary, null, 2)}\n`
);

// Generate a real sample receipt via the local @knolo/mcp stdio server.
const auditDir = path.join(work, 'audit');
mkdirSync(auditDir, { recursive: true });
const mcpConfigPath = path.join(work, 'knolo-mcp.json');
writeFileSync(
  mcpConfigPath,
  `${JSON.stringify(
    {
      agentId: 'finops-auditor',
      auditDir,
      mounts: [
        {
          id: 'upstream',
          path: upstream.imagePath,
          sha256: upstream.sha256,
          stateRoot: upstream.stateRoot,
          policyPath: path.join(verifyDir, 'policy.upstream.json'),
          agents: ['finops-auditor'],
          principal: 'box:reader',
        },
        {
          id: 'derived',
          path: derived.imagePath,
          sha256: derived.sha256,
          stateRoot: derived.stateRoot,
          policyPath: path.join(verifyDir, 'policy.derived.json'),
          agents: ['finops-auditor'],
          principal: 'box:reader',
        },
      ],
    },
    null,
    2
  )}\n`
);

const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
  cwd: repo,
  stdio: ['pipe', 'pipe', 'pipe'],
});
const pending = new Map();
let nextId = 1;
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});
const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
rl.on('line', (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const entry = pending.get(msg.id);
  if (!entry) return;
  pending.delete(msg.id);
  clearTimeout(entry.timer);
  if (msg.error) entry.reject(new Error(JSON.stringify(msg.error)));
  else entry.resolve(msg.result);
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for MCP ${method}\n${stderr}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'llm-agent-finops-builder', version: '1.0.0' },
  });
  child.stdin.write(
    `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
  );

  const searchResult = await request('tools/call', {
    name: 'knolo_search',
    arguments: {
      imageIds: ['derived'],
      query: 'circuit breaker failover Retry-After',
      limit: 5,
    },
  });
  assert.ok(!searchResult.isError, JSON.stringify(searchResult));
  const text =
    searchResult.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = searchResult.structuredContent ?? JSON.parse(text);
  const receiptId =
    payload.receipts?.[0]?.receiptId ?? payload.hits?.[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_/);

  const sampleReceiptPath = path.join(verifyDir, 'search.receipt.json');
  rmSync(sampleReceiptPath, { force: true });
  run(cliBin, [
    'receipt',
    'export',
    receiptId,
    '--config',
    mcpConfigPath,
    '--redact',
    '--out',
    sampleReceiptPath,
  ]);

  const verifyOut = run(cliBin, [
    'receipt',
    'verify',
    sampleReceiptPath,
    '--pack',
    derived.imagePath,
  ]);
  writeFileSync(
    path.join(verifyDir, 'search.verify.json'),
    `${JSON.stringify(JSON.parse(verifyOut), null, 2)}\n`
  );

  const citeOut = run(cliBin, [
    'receipt',
    'cite',
    sampleReceiptPath,
    '--pack',
    derived.imagePath,
  ]);
  writeFileSync(
    path.join(verifyDir, 'search.cite.json'),
    `${JSON.stringify(JSON.parse(citeOut), null, 2)}\n`
  );

  const tamperedPath = path.join(work, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(sampleReceiptPath, 'utf8'));
  tamperedBundle.pack.byteSha256 = '0'.repeat(64);
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tamperedRes = runRaw(cliBin, [
    'receipt',
    'verify',
    tamperedPath,
    '--pack',
    derived.imagePath,
  ]);
  assert.notEqual(tamperedRes.status, 0);
  writeFileSync(
    path.join(verifyDir, 'search.verify-tampered.json'),
    `${JSON.stringify(
      {
        exitCode: tamperedRes.status,
        stderr: tamperedRes.stderr.trim(),
      },
      null,
      2
    )}\n`
  );
} finally {
  rl.close();
  child.stdin.end();
  child.kill();
}

console.log(
  JSON.stringify(
    {
      built: true,
      upstream: { sha256: upstream.sha256, stateRoot: upstream.stateRoot },
      derived: { sha256: derived.sha256, stateRoot: derived.stateRoot },
      compositionRoot,
    },
    null,
    2
  )
);
