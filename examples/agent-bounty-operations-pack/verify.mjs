// Original offline exercise of this pack's MCP search, receipt and decision path.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  cpSync,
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
import {
  compareOfferSnapshots,
  reconcile,
  reconcilePortfolio,
  triageOpportunity,
} from './triage.mjs';

const folder = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(folder, '../..');
const saveFixture =
  process.argv[2] === '--save-fixture' && process.argv.length === 3;
if (process.argv.length > 2 && !saveFixture) {
  throw new Error('usage: node verify.mjs [--save-fixture]');
}
const paths = {
  box: path.join(root, 'packages/box/bin/knolo-box.mjs'),
  cli: path.join(root, 'packages/cli/bin/knolo.mjs'),
  mcp: path.join(root, 'packages/mcp/bin/knolo-mcp.mjs'),
  image: path.join(folder, 'verification/skills.v5'),
  pins: path.join(folder, 'verification/pins.json'),
  policy: path.join(folder, 'verification/policy.json'),
};

function command(program, args) {
  const result = spawnSync(process.execPath, [program, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return result;
}

function success(program, args) {
  const result = command(program, args);
  assert.equal(
    result.status,
    0,
    `${args.join(' ')}: ${result.stderr || result.stdout}`
  );
  return result.stdout;
}

function resultBody(reply) {
  if (reply.isError) throw new Error(JSON.stringify(reply));
  return (
    reply.structuredContent ??
    JSON.parse(reply.content.find((item) => item.type === 'text').text)
  );
}

class LocalMcp {
  #next = 1;
  #waiting = new Map();
  #lines;
  #process;
  #errors = '';

  constructor(config) {
    this.#process = spawn(process.execPath, [paths.mcp, '--config', config], {
      cwd: root,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.#process.stderr.setEncoding('utf8');
    this.#process.stderr.on('data', (chunk) => {
      this.#errors += chunk;
    });
    this.#lines = readline.createInterface({ input: this.#process.stdout });
    this.#lines.on('line', (line) => {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      const waiter = this.#waiting.get(message.id);
      if (!waiter) return;
      this.#waiting.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error)
        waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    });
    this.#process.on('exit', (code) => {
      for (const waiter of this.#waiting.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`MCP server exited ${code}: ${this.#errors}`));
      }
      this.#waiting.clear();
    });
  }

  call(method, params = {}) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Error(`MCP ${method} timed out: ${this.#errors}`));
      }, 15000);
      this.#waiting.set(id, { resolve, reject, timer });
      this.#process.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  notice(method) {
    this.#process.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method })}\n`
    );
  }

  close() {
    for (const waiter of this.#waiting.values()) clearTimeout(waiter.timer);
    this.#waiting.clear();
    this.#lines.close();
    this.#process.kill();
  }
}

const imageBytes = readFileSync(paths.image);
const pin = JSON.parse(readFileSync(paths.pins, 'utf8')).scopes.skills;
const digest = createHash('sha256').update(imageBytes).digest('hex');
assert.equal(digest, pin.sha256);
assert.ok(
  readFileSync(path.join(folder, 'README.md'), 'utf8').includes(pin.stateRoot)
);

const scratch = mkdtempSync(path.join(os.tmpdir(), 'bounty-pack-check-'));
const audit = path.join(scratch, 'audit');
const mountConfig = path.join(scratch, 'mcp.json');
mkdirSync(audit);
writeFileSync(
  mountConfig,
  JSON.stringify({
    agentId: 'bounty-ops-reader',
    auditDir: audit,
    mounts: [
      {
        id: 'skills',
        path: paths.image,
        sha256: digest,
        stateRoot: pin.stateRoot,
        policyPath: paths.policy,
        agents: ['bounty-ops-reader'],
        principal: 'box:reader',
      },
    ],
  })
);

let server;
try {
  server = new LocalMcp(mountConfig);
  await server.call('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'agent-bounty-pack-check', version: '1.0.0' },
  });
  server.notice('notifications/initialized');
  const available = (await server.call('tools/list')).tools.map(
    (tool) => tool.name
  );
  for (const name of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]) {
    assert.ok(available.includes(name), `missing ${name}`);
  }

  const search = resultBody(
    await server.call('tools/call', {
      name: 'knolo_search',
      arguments: { query: 'agent bounty payout', limit: 5 },
    })
  );
  assert.ok(search.hits?.length > 0);
  const hit = search.hits[0];
  const fetched = resultBody(
    await server.call('tools/call', {
      name: 'knolo_get',
      arguments: {
        imageId: hit.imageId ?? 'skills',
        objectId: hit.objectId,
        stateRoot: hit.stateRoot ?? pin.stateRoot,
      },
    })
  );
  assert.equal(fetched.stateRoot, pin.stateRoot);
  assert.match(fetched.content, /bounty/i);
  const receiptId = search.receipts?.[0]?.receiptId ?? hit.receiptId;
  assert.match(receiptId, /^qr_/);

  const mounted = resultBody(
    await server.call('tools/call', {
      name: 'knolo_status',
      arguments: {},
    })
  );
  assert.equal(mounted.mounts[0].stateRoot, pin.stateRoot);
  const checked = resultBody(
    await server.call('tools/call', {
      name: 'knolo_verify',
      arguments: {},
    })
  );
  assert.equal(checked.results[0].valid, true);

  const portable = path.join(scratch, 'receipt.json');
  success(paths.cli, [
    'receipt',
    'export',
    receiptId,
    '--config',
    mountConfig,
    '--redact',
    '--out',
    portable,
  ]);
  const replay = JSON.parse(
    success(paths.cli, ['receipt', 'verify', portable, '--pack', paths.image])
  );
  assert.equal(replay.ok, true);
  assert.equal(replay.integrity, 'record-and-replay');
  assert.equal(replay.redactedCaller, true);
  const citation = JSON.parse(
    success(paths.cli, ['receipt', 'cite', portable, '--pack', paths.image])
  );
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.equal(citation.pack.byteSha256, digest);

  const savedBundle = path.join(folder, 'verification/search.receipt.json');
  if (saveFixture) copyFileSync(portable, savedBundle);
  const savedReplay = JSON.parse(
    success(paths.cli, [
      'receipt',
      'verify',
      savedBundle,
      '--pack',
      paths.image,
    ])
  );
  const savedCitation = JSON.parse(
    success(paths.cli, ['receipt', 'cite', savedBundle, '--pack', paths.image])
  );
  assert.equal(savedReplay.ok, true);
  assert.equal(savedReplay.redactedCaller, true);
  assert.equal(savedReplay.byteSha256, digest);
  assert.equal(savedCitation.pack.stateRoot, pin.stateRoot);

  const altered = JSON.parse(readFileSync(portable, 'utf8'));
  altered.pack.byteSha256 = '0'.repeat(64);
  const alteredFile = path.join(scratch, 'altered.json');
  writeFileSync(alteredFile, JSON.stringify(altered));
  assert.notEqual(
    command(paths.cli, [
      'receipt',
      'verify',
      alteredFile,
      '--pack',
      paths.image,
    ]).status,
    0
  );

  // A genuinely rebuilt image with revised text cannot replay an older receipt.
  const revisionSkills = path.join(scratch, 'revised-skills');
  cpSync(path.join(folder, 'skills'), revisionSkills, { recursive: true });
  appendFileSync(
    path.join(revisionSkills, 'intake/SKILL.md'),
    '\nSynthetic revised rule for drift check.\n'
  );
  const revisionOutput = path.join(scratch, 'revised-output');
  const revisionConfig = path.join(scratch, 'revised-box.json');
  writeFileSync(
    revisionConfig,
    JSON.stringify({
      output: revisionOutput,
      grokHome: scratch,
      agents: ['bounty-ops-reader'],
      scopes: {
        skills: { roots: [revisionSkills] },
        files: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  success(paths.box, ['build', '--config', revisionConfig]);
  const revisedImage = path.join(revisionOutput, 'skills.v5');
  const revisedDigest = createHash('sha256')
    .update(readFileSync(revisedImage))
    .digest('hex');
  assert.notEqual(revisedDigest, digest);
  assert.notEqual(
    command(paths.cli, ['receipt', 'verify', portable, '--pack', revisedImage])
      .status,
    0
  );

  const readFixture = (name) =>
    JSON.parse(readFileSync(path.join(folder, 'fixtures', name), 'utf8'));
  const attempt = triageOpportunity(
    readFixture('contest.json'),
    readFixture('operator.json'),
    '2026-12-20T14:00:00Z'
  );
  assert.equal(attempt.decision, 'ready-to-attempt');
  assert.equal(attempt.earnedMinor, 0);
  const revisedOffer = readFixture('contest-revised.json');
  const drift = compareOfferSnapshots(
    readFixture('contest.json'),
    revisedOffer
  );
  assert.equal(drift.decision, 'hold-for-recheck');
  const laterAttempt = triageOpportunity(
    revisedOffer,
    readFixture('operator.json'),
    '2026-12-20T14:00:00Z'
  );
  assert.equal(laterAttempt.decision, 'skip');
  const settlement = reconcile(readFixture('ledger.json'));
  assert.deepEqual(settlement.received, { HKD: 77500 });
  const portfolio = reconcilePortfolio([
    {
      id: 'pending-example',
      events: [
        {
          type: 'submitted',
          reference: 'https://example.org/submission/pending',
        },
      ],
    },
    { id: 'paid-example', events: readFixture('ledger.json') },
  ]);
  assert.deepEqual(
    portfolio.opportunities.map((item) => item.state),
    ['submitted', 'paid']
  );
  assert.deepEqual(portfolio.receivedByCurrency, { HKD: 77500 });

  console.log(
    JSON.stringify(
      {
        ok: true,
        query: 'agent bounty payout',
        hitCount: search.hits.length,
        fetchedPinnedRule: true,
        imageSha256: digest,
        stateRoot: pin.stateRoot,
        receiptVerify: replay.ok,
        receiptIntegrity: replay.integrity,
        callerRedacted: replay.redactedCaller,
        citeVersion: citation.version,
        receiptVerifyOutput: replay,
        receiptCiteOutput: citation,
        savedReceiptReplayed: savedReplay.ok,
        savedReceiptVerifyOutput: savedReplay,
        savedReceiptCiteOutput: savedCitation,
        modifiedReceiptRejected: true,
        revisedImageRejectedOldReceipt: true,
        syntheticDecision: attempt.decision,
        syntheticEarnedMinor: attempt.earnedMinor,
        syntheticTermsDecision: drift.decision,
        syntheticChangedFields: drift.changedFields,
        syntheticLatestDecision: laterAttempt.decision,
        syntheticReceived: settlement.received,
        syntheticPortfolioStates: portfolio.opportunities.map(
          (item) => item.state
        ),
        syntheticPortfolioReceived: portfolio.receivedByCurrency,
        evidenceNotVerifiedByTool: settlement.evidenceNotVerifiedByTool,
      },
      null,
      2
    )
  );
} finally {
  server?.close();
  rmSync(scratch, { recursive: true, force: true });
}
