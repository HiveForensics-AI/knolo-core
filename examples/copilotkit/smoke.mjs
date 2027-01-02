// Offline smoke test for examples/copilotkit/.
// Validates knolo-mcp.example.json, mounts two pinned V5 Knowledge Images
// through createKnoloCopilotKitTools, exercises knolo_status, knolo_verify,
// knolo_search, knolo_get, per-pack qr_ receipts matching hits, offline
// knolo receipt export/verify/cite (knolo-verified-answer-v1), and fail-closed
// guards without calling a model or network.
// Usage: node --test examples/copilotkit/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';
import {
  KNOLO_COPILOTKIT_TOOL_NAMES,
  createKnoloCopilotKitTools,
  loadKnoloCopilotKitConfigFile,
} from './knolo-tools.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const glamaDir = path.join(repoRoot, 'examples/glama');

const ALLOW_READER_POLICY = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

test('knolo-mcp.example.json has valid CopilotKit pinned mount structure', async () => {
  const sample = JSON.parse(
    await readFile(path.join(here, 'knolo-mcp.example.json'), 'utf8')
  );
  assert.equal(typeof sample.agentId, 'string');
  assert.ok(sample.agentId.length > 0);
  assert.ok(path.posix.isAbsolute(sample.auditDir));
  assert.ok(Array.isArray(sample.mounts) && sample.mounts.length === 1);
  const mount = sample.mounts[0];
  assert.ok(path.posix.isAbsolute(mount.path));
  assert.ok(path.posix.isAbsolute(mount.policyPath));
  assert.match(mount.sha256, /^[0-9a-f]{64}$/);
  assert.match(mount.stateRoot, /^sha256-[0-9a-f]{64}$/);
  assert.ok(
    Array.isArray(mount.agents) && mount.agents.includes(sample.agentId)
  );
  assert.equal(mount.principal, 'mcp:reader');
});

test('CopilotKit server tools search two pinned V5 packs, match per-pack receipts to hits, verify, and cite offline', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-copilotkit-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });

    const billingImage = createKnowledgeImageV5({
      policy: ALLOW_READER_POLICY,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Annual enterprise refunds require VP finance approval within 30 days.'
          ),
          meta: { namespace: 'billing', source: 'refunds.md' },
        },
      ],
    });
    const billingPath = path.join(tmpRoot, 'billing.v5');
    const billingSha = createHash('sha256')
      .update(billingImage.bytes)
      .digest('hex');
    const billingPolicyPath = path.join(tmpRoot, 'billing-policy.json');
    await writeFile(billingPath, billingImage.bytes);
    await writeFile(
      billingPolicyPath,
      `${JSON.stringify(ALLOW_READER_POLICY, null, 2)}\n`
    );

    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const configPayload = {
      agentId: 'copilotkit-web',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['copilotkit-web'],
          principal: 'mcp:reader',
        },
        {
          id: 'billing-pack',
          path: billingPath,
          sha256: billingSha,
          stateRoot: billingImage.stateRoot,
          policyPath: billingPolicyPath,
          agents: ['copilotkit-web'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(configPayload, null, 2)}\n`);

    const loaded = await loadKnoloCopilotKitConfigFile(configPath);
    const knolo = await createKnoloCopilotKitTools(loaded);

    assert.deepEqual(
      knolo.tools.map((tool) => tool.name),
      [...KNOLO_COPILOTKIT_TOOL_NAMES]
    );
    assert.deepEqual(
      knolo.actions.map((action) => action.name),
      [...KNOLO_COPILOTKIT_TOOL_NAMES]
    );

    // 1. knolo_status via BuiltInAgent tool execute
    const status = await knolo.byName.knolo_status.execute({});
    assert.equal(status.agentId, 'copilotkit-web');
    assert.equal(status.mounts.length, 2);
    const statusById = new Map(status.mounts.map((m) => [m.imageId, m]));
    assert.equal(statusById.get('glama-demo')?.stateRoot, glamaPins.stateRoot);
    assert.equal(
      statusById.get('billing-pack')?.stateRoot,
      billingImage.stateRoot
    );

    // 2. knolo_verify via CopilotRuntime action handler
    const verifyAction = knolo.actions.find((a) => a.name === 'knolo_verify');
    const verified = await verifyAction.handler({});
    assert.equal(verified.verifications.length, 2);
    for (const v of verified.verifications) {
      assert.equal(v.valid, true);
    }

    // 3. knolo_search across both mounted pinned packs
    const search = await knolo.byName.knolo_search.execute({
      query: 'enterprise refunds',
      limit: 4,
    });
    assert.equal(search.version, 1);
    assert.ok(search.hits.length >= 1, 'expected at least one grounded hit');
    assert.equal(
      search.receipts.length,
      2,
      'expected one per-pack receipt per mounted pack'
    );
    assert.equal(search.citations.length, search.hits.length);

    // Confirm every hit matches its pack's receiptId and roots in receipts[] and on disk.
    const receiptByImage = new Map(
      search.receipts.map((entry) => [entry.imageId, entry])
    );
    for (const hit of search.hits) {
      assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
      const packReceipt = receiptByImage.get(hit.imageId);
      assert.ok(
        packReceipt,
        `missing per-pack receipt entry for ${hit.imageId}`
      );
      assert.equal(hit.receiptId, packReceipt.receiptId);
      assert.equal(hit.stateRoot, packReceipt.stateRoot);
      assert.equal(hit.planRoot, packReceipt.planRoot);
      assert.equal(hit.resultRoot, packReceipt.resultRoot);
    }

    const billingHit = search.hits.find(
      (hit) => hit.imageId === 'billing-pack'
    );
    assert.ok(billingHit, 'expected hit from billing-pack');
    assert.match(billingHit.excerpt, /Annual enterprise refunds/);

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.equal(auditFiles.length, 2);
    const writtenReceipt = JSON.parse(
      await readFile(
        path.join(auditDir, `${billingHit.receiptId}.json`),
        'utf8'
      )
    );
    assert.equal(writtenReceipt.version, 'openclaw-knolo-query-v1');
    assert.equal(writtenReceipt.imageId, 'billing-pack');
    assert.equal(writtenReceipt.stateRoot, billingImage.stateRoot);

    // 4. knolo_get using exact imageId, objectId, and stateRoot from hit
    const fetched = await knolo.byName.knolo_get.execute({
      imageId: billingHit.imageId,
      objectId: billingHit.objectId,
      stateRoot: billingHit.stateRoot,
    });
    assert.equal(fetched.stateRoot, billingImage.stateRoot);
    assert.match(fetched.content, /VP finance approval/);

    // 5. knolo_verify with receiptId replays the query receipt
    const receiptCheck = await knolo.byName.knolo_verify.execute({
      imageId: 'billing-pack',
      receiptId: billingHit.receiptId,
    });
    assert.equal(receiptCheck.receiptVerified, true);
    assert.equal(receiptCheck.receiptId, billingHit.receiptId);

    // 6. Export portable receipt bundle, verify offline, and emit knolo-verified-answer-v1 citation
    const bundlePath = path.join(tmpRoot, 'bundle.json');
    const exp = spawnSync(
      process.execPath,
      [
        cliBin,
        'receipt',
        'export',
        billingHit.receiptId,
        '--config',
        configPath,
        '--out',
        bundlePath,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(exp.status, 0, exp.stderr);

    const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
    const coreReport = verifyKnoloReceiptBundleV1(bundle, billingImage.bytes);
    assert.equal(coreReport.ok, true);
    assert.equal(coreReport.receiptId, billingHit.receiptId);
    assert.equal(coreReport.stateRoot, billingImage.stateRoot);

    const ver = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', bundlePath, '--pack', billingPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(ver.status, 0, ver.stderr);

    const cite = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'cite', bundlePath, '--pack', billingPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(cite.status, 0, cite.stderr);
    const cited = JSON.parse(cite.stdout);
    assert.equal(cited.version, 'knolo-verified-answer-v1');
    assert.match(cited.bundleSha256, /^sha256-[0-9a-f]{64}$/);
    assert.equal(cited.pack.byteSha256, billingSha);
    assert.equal(cited.pack.stateRoot, billingImage.stateRoot);

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'copilotkit',
          modelCalled: false,
          tools: KNOLO_COPILOTKIT_TOOL_NAMES,
          mounts: status.mounts.length,
          receiptsWritten: auditFiles.length,
          citedVersion: cited.version,
        },
        null,
        2
      )
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('CopilotKit tools fail closed on missing/relative configs, tampered pins, unwritable auditDir, and adversarial inputs', async () => {
  const glamaPins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-copilotkit-neg-')
  );
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    await assert.rejects(
      () => loadKnoloCopilotKitConfigFile('relative/knolo-mcp.json'),
      /absolute path/
    );
    await assert.rejects(
      () =>
        loadKnoloCopilotKitConfigFile(
          path.join(tmpRoot, 'does-not-exist.json')
        ),
      /could not be read/
    );

    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const baseConfig = {
      agentId: 'copilotkit-web',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(glamaDir, 'demo.v5'),
          sha256: glamaPins.sha256,
          stateRoot: glamaPins.stateRoot,
          policyPath: path.join(glamaDir, 'policy.json'),
          agents: ['copilotkit-web'],
          principal: 'mcp:reader',
        },
      ],
    };

    // Tampered sha256 pin fails closed on mount.
    await assert.rejects(
      () =>
        createKnoloCopilotKitTools({
          ...baseConfig,
          mounts: [{ ...baseConfig.mounts[0], sha256: 'f'.repeat(64) }],
        }),
      /sha256|pin|digest|mismatch/i
    );

    // Unwritable auditDir fails closed with AUDIT_UNAVAILABLE.
    const blocker = path.join(tmpRoot, 'not-a-dir');
    await writeFile(blocker, 'blocked', 'utf8');
    const blockedTools = await createKnoloCopilotKitTools({
      ...baseConfig,
      auditDir: path.join(blocker, 'audit'),
    });
    await assert.rejects(
      () => blockedTools.byName.knolo_search.execute({ query: 'refunds' }),
      (err) => err?.code === 'AUDIT_UNAVAILABLE'
    );

    // Adversarial inputs: revoked Proxy, stripped exotics, -0 numbers, sparse 10M, 0 -> -0 mutLen.
    const knolo = await createKnoloCopilotKitTools(baseConfig);
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    await assert.rejects(
      () => knolo.byName.knolo_search.execute(revoked),
      /plain object/
    );
    await assert.rejects(
      () => createKnoloCopilotKitTools(revoked),
      /plain object/
    );

    const rejected = Promise.reject(new Error('handled-copilotkit'));
    rejected.catch(() => {});
    async function* asyncGen() {
      yield 1;
    }
    class CustomInput {}

    const exotics = [
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      rejected,
      new Error('err'),
      new Date(),
      new Map(),
      new Set(),
      new Map().entries(),
      new Set().values(),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      ''.matchAll(/a/g),
      (function* () {
        yield 1;
      })(),
      asyncGen(),
      new EventTarget(),
      new Event('x'),
      new AbortController(),
      new AbortController().signal,
      new URL('https://example.test'),
      new URLSearchParams('q=1'),
      new DOMException('dom'),
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      new WritableStream(),
      new TransformStream(),
      new Headers(),
      new FormData(),
      new Response('ok'),
      new Request('https://example.test'),
      new Intl.Collator('en'),
      new Intl.DateTimeFormat('en'),
      new Intl.DisplayNames('en', { type: 'region' }),
      new Intl.ListFormat('en'),
      new Intl.Locale('en'),
      new Intl.NumberFormat('en'),
      new Intl.PluralRules('en'),
      new Intl.RelativeTimeFormat('en'),
      new Intl.Segmenter('en'),
      new Number(1),
      new String('x'),
      new Boolean(true),
    ];
    for (const item of exotics) {
      for (const proto of [Object.prototype, null]) {
        Object.setPrototypeOf(item, proto);
        try {
          Object.assign(item, { query: 'refunds' });
        } catch {
          /* read-only */
        }
        await assert.rejects(
          () => knolo.byName.knolo_search.execute(item),
          /plain object/
        );
      }
    }
    await assert.rejects(
      () =>
        knolo.byName.knolo_search.execute(
          Object.assign(new CustomInput(), { query: 'refunds' })
        ),
      /plain object/
    );

    // -0 rejection on numeric bounds.
    await assert.rejects(
      () => knolo.byName.knolo_search.execute({ query: 'refunds', limit: -0 }),
      /safe integer/
    );
    await assert.rejects(
      () =>
        knolo.byName.knolo_get.execute({
          imageId: 'glama-demo',
          objectId: 'obj-1',
          stateRoot: glamaPins.stateRoot,
          start: -0,
        }),
      /safe integer/
    );

    // O(1) sparse 10M array and 0 -> -0 mutating length on imageIds.
    const sparse = [];
    sparse.length = 10_000_000;
    await assert.rejects(
      () =>
        knolo.byName.knolo_search.execute({
          query: 'refunds',
          imageIds: sparse,
        }),
      /dense array/
    );
    let lenReads = 0;
    const mutLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    await assert.rejects(
      () =>
        knolo.byName.knolo_search.execute({
          query: 'refunds',
          imageIds: mutLen,
        }),
      /mutated/
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
