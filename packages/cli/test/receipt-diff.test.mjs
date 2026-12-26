import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runReceiptCli } from '../bin/receipt.mjs';

const coreUrl = pathToFileURL(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../core/dist/index.js'
  )
).href;
const core = await import(coreUrl);

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function imageWith(text = 'billing note') {
  return core.createKnowledgeImageV5({
    actor: 'receipt-diff-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function queryReceipt(
  image,
  expression = 'FROM chunk SEARCH "billing" LIMIT 5'
) {
  const queryResult = core.queryKnowledgeImageV5(image, expression);
  const authorization = core.evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: hit ? [{ objectId: hit.objectId, start: 0, end: 7 }] : [],
  };
  return {
    ...body,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(body)
    ),
  };
}

function bundleFor(image, receipt, overrides = {}) {
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt,
    ...overrides,
  };
}

async function layout() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-diff-'));
  return cwd;
}

async function writeBundle(cwd, name, bundle) {
  const file = path.join(cwd, name);
  await writeFile(file, JSON.stringify(bundle, null, 2));
  return name;
}

function runDiff(cwd, args) {
  let printed = '';
  const report = runReceiptCli(['diff', ...args], {
    cwd,
    print: (text) => {
      printed += `${text}\n`;
    },
  });
  return Promise.resolve(report).then((value) => ({ value, printed }));
}

test('diff reports two identical bundles as identical', async () => {
  const cwd = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    const bundle = bundleFor(image, receipt);
    const left = await writeBundle(cwd, 'left.json', bundle);
    const right = await writeBundle(cwd, 'right.json', bundle);
    const { value, printed } = await runDiff(cwd, [left, right]);
    assert.equal(value.identical, true);
    assert.deepEqual(value.changes, []);
    assert.equal(value.version, 'knolo-receipt-diff-v1');
    assert.match(printed, /identical: yes/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('diff names the pack pin, policy and query that changed', async () => {
  const cwd = await layout();
  try {
    const image = imageWith('billing note');
    const other = imageWith('refund note');
    const left = await writeBundle(
      cwd,
      'left.json',
      bundleFor(image, queryReceipt(image))
    );
    const right = await writeBundle(
      cwd,
      'right.json',
      bundleFor(
        other,
        queryReceipt(other, 'FROM chunk SEARCH "refund" LIMIT 5'),
        {
          policy: {
            version: 1,
            default: 'allow',
            rules: [],
          },
        }
      )
    );
    const { value, printed } = await runDiff(cwd, [left, right]);
    assert.equal(value.identical, false);
    const fields = value.changes.map((change) => change.field);
    assert.ok(fields.includes('pack.byteSha256'));
    assert.ok(fields.includes('pack.stateRoot'));
    assert.ok(fields.includes('policy'));
    assert.ok(fields.includes('receipt.query'));
    const query = value.changes.find(
      (change) => change.field === 'receipt.query'
    );
    assert.equal(query.before, 'FROM chunk SEARCH "billing" LIMIT 5');
    assert.equal(query.after, 'FROM chunk SEARCH "refund" LIMIT 5');
    assert.match(printed, /identical: no/);
    assert.match(printed, /pack\.stateRoot:/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('diff --json prints the same report as JSON', async () => {
  const cwd = await layout();
  try {
    const image = imageWith();
    const left = await writeBundle(
      cwd,
      'left.json',
      bundleFor(image, queryReceipt(image))
    );
    const right = await writeBundle(
      cwd,
      'right.json',
      bundleFor(image, queryReceipt(image), { principal: 'box:auditor' })
    );
    const { value, printed } = await runDiff(cwd, [left, right, '--json']);
    const parsed = JSON.parse(printed.trim());
    assert.deepEqual(parsed, value);
    assert.equal(parsed.identical, false);
    const principal = parsed.changes.find(
      (change) => change.field === 'principal'
    );
    assert.equal(principal.before, 'box:reader');
    assert.equal(principal.after, 'box:auditor');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('diff refuses a file that is not a receipt bundle', async () => {
  const cwd = await layout();
  try {
    const image = imageWith();
    const left = await writeBundle(
      cwd,
      'left.json',
      bundleFor(image, queryReceipt(image))
    );
    await writeFile(path.join(cwd, 'not-a-bundle.json'), '{"hello":"world"}');
    await assert.rejects(
      () => runDiff(cwd, [left, 'not-a-bundle.json']),
      /Not a knolo-receipt-bundle-v1 file/
    );
    await writeFile(path.join(cwd, 'broken.json'), '{not json');
    await assert.rejects(
      () => runDiff(cwd, [left, 'broken.json']),
      /Receipt bundle is invalid JSON/
    );
    await assert.rejects(
      () => runDiff(cwd, [left]),
      /Usage: knolo receipt export/
    );
    await assert.rejects(
      () => runDiff(cwd, [left, left, '--wat']),
      /Unknown option --wat/
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('diff tolerates a UTF-8 byte order mark in a bundle', async () => {
  const cwd = await layout();
  try {
    const image = imageWith();
    const bundle = bundleFor(image, queryReceipt(image));
    const left = await writeBundle(cwd, 'left.json', bundle);
    await writeFile(
      path.join(cwd, 'bom.json'),
      `\uFEFF${JSON.stringify(bundle, null, 2)}`
    );
    const { value } = await runDiff(cwd, [left, 'bom.json']);
    assert.equal(value.identical, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
