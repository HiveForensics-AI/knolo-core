import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
} from '../../core/dist/index.js';

const cliPath = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));

function run(args, cwd) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
  });
}

function fixture(root) {
  const auditDir = path.join(root, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const policy = { version: 1, default: 'allow' };
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Invoice retention policy'),
        meta: { source: 'policy.md' },
      },
    ],
    policy,
  });
  const imagePath = path.join(root, 'knowledge.v5');
  const policyPath = path.join(root, 'policy.json');
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, JSON.stringify(policy));
  const queryResult = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'all',
      terms: [{ text: 'invoice', phrase: false }],
      rank: 'relevance',
    },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'support:reader',
    'query'
  );
  const receiptId = 'qr_0123456789abcdef01234567';
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId,
    createdAt: '2026-11-30T00:00:00.000Z',
    imageId: 'support',
    byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', sessionId: 'session-1' },
    query: 'invoice',
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 1,
    queryResult,
    authorization,
    returned: [
      {
        objectId: authorization.allowedHits[0].objectId,
        start: 0,
        end: image.objects[0].bytes.length,
      },
    ],
  };
  const receipt = {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
  writeFileSync(
    path.join(auditDir, `${receiptId}.json`),
    JSON.stringify(receipt)
  );
  const configPath = path.join(root, 'knolo-mcp.json');
  writeFileSync(
    configPath,
    JSON.stringify({
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'support',
          path: imagePath,
          sha256: body.byteSha256,
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'support:reader',
        },
      ],
    })
  );
  return { imagePath, configPath, receiptId };
}

test('receipt help is available without loading a config or image', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-help-'));
  try {
    const result = run(['receipt', '--help'], root);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /knolo receipt export/);
    assert.match(result.stdout, /knolo receipt verify/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('receipt export and standalone verify work without the original audit directory', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-cli-'));
  try {
    const { imagePath, receiptId } = fixture(root);
    const bundlePath = path.join(root, 'portable.json');
    const exported = run(
      [
        'receipt',
        'export',
        receiptId,
        '--out',
        bundlePath,
        '--reference',
        'acme/policies@1.0.0',
      ],
      root
    );
    assert.equal(exported.status, 0, exported.stderr);
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    assert.equal(bundle.pack.reference, 'acme/policies@1.0.0');
    assert.equal(bundle.type, 'openclaw-knolo-query-v1');

    rmSync(path.join(root, 'audit'), { recursive: true, force: true });
    const verified = run(
      ['receipt', 'verify', bundlePath, '--pack', imagePath],
      root
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).recordDigestVerified, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('standalone receipt verify resolves a pinned publisher reference from the local cache', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-reference-'));
  try {
    const { imagePath, configPath, receiptId } = fixture(root);
    const bundlePath = path.join(root, 'portable.json');
    const exported = run(
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--out',
        bundlePath,
      ],
      root
    );
    assert.equal(exported.status, 0, exported.stderr);
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    const cacheDir = path.join(root, '.knolo', 'cache', 'sha256');
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      path.join(cacheDir, `${bundle.pack.byteSha256}.knolo`),
      readFileSync(imagePath)
    );
    writeFileSync(
      path.join(root, 'knolo.lock.json'),
      JSON.stringify({
        packs: {
          'acme/policies': {
            version: '1.0.0',
            sha256: bundle.pack.byteSha256,
            stateRoot: bundle.pack.stateRoot,
          },
        },
      })
    );
    rmSync(path.join(root, 'audit'), { recursive: true, force: true });
    const verified = run(
      ['receipt', 'verify', bundlePath, '--pack', 'acme/policies@1.0.0'],
      root
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).verified, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('standalone receipt verify resolves a SHA-256 pin from the local cache', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-digest-'));
  try {
    const { imagePath, configPath, receiptId } = fixture(root);
    const bundlePath = path.join(root, 'portable.json');
    const exported = run(
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--out',
        bundlePath,
      ],
      root
    );
    assert.equal(exported.status, 0, exported.stderr);
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    const cacheDir = path.join(root, '.knolo', 'cache', 'sha256');
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      path.join(cacheDir, `${bundle.pack.byteSha256}.knolo`),
      readFileSync(imagePath)
    );
    rmSync(path.join(root, 'audit'), { recursive: true, force: true });
    const verified = run(
      [
        'receipt',
        'verify',
        bundlePath,
        '--pack',
        `sha256:${bundle.pack.byteSha256}`,
      ],
      root
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).verified, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('caller-redacted receipt export still verifies query and authorization', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-redacted-'));
  try {
    const { imagePath, configPath, receiptId } = fixture(root);
    const bundlePath = path.join(root, 'redacted.json');
    const exported = run(
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--out',
        bundlePath,
        '--redact-caller',
      ],
      root
    );
    assert.equal(exported.status, 0, exported.stderr);
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    assert.equal('caller' in bundle.receipt, false);
    assert.deepEqual(bundle.redaction, { caller: 'omitted' });
    const verified = run(
      ['receipt', 'verify', bundlePath, '--pack', imagePath],
      root
    );
    assert.equal(verified.status, 0, verified.stderr);
    const result = JSON.parse(verified.stdout);
    assert.equal(result.redacted, true);
    assert.equal(result.recordDigestVerified, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('standalone receipt verify rejects a tampered query plan', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'knolo-receipt-tamper-'));
  try {
    const { imagePath, configPath, receiptId } = fixture(root);
    const bundlePath = path.join(root, 'tampered.json');
    const exported = run(
      [
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--out',
        bundlePath,
      ],
      root
    );
    assert.equal(exported.status, 0, exported.stderr);
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    bundle.receipt.queryResult.plan.textQuery.terms[0].text = 'payroll';
    const changedBody = { ...bundle.receipt };
    delete changedBody.recordDigest;
    bundle.receipt.recordDigest = digestDomain(
      'openclaw-query-receipt',
      canonicalCbor(changedBody)
    );
    writeFileSync(bundlePath, JSON.stringify(bundle));
    const verified = run(
      ['receipt', 'verify', bundlePath, '--pack', imagePath],
      root
    );
    assert.notEqual(verified.status, 0);
    assert.match(verified.stderr, /query result root mismatch/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
