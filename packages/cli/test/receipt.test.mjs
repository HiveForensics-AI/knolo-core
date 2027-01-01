import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import {
  access,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runReceiptCli } from '../bin/receipt.mjs';
import { cachePath } from '../bin/registry/lockfile.mjs';

const coreUrl = pathToFileURL(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../core/dist/index.js'
  )
).href;
const core = await import(coreUrl);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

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

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = stable(value[key]);
    }
    return sorted;
  }
  return value;
}

function imageWith(text = 'billing note') {
  return core.createKnowledgeImageV5({
    actor: 'receipt-test',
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

function queryReceipt(image) {
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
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

function evidenceReceipt(image) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_cortex_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED' },
  };
  return {
    ...body,
    recordDigest: createHash('sha256')
      .update(JSON.stringify(stable(body)))
      .digest('hex'),
  };
}

async function layout() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-'));
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-receipt-home-'));
  return { cwd, home };
}

async function outputFixture() {
  const { cwd, home } = await layout();
  const image = imageWith();
  const receipt = queryReceipt(image);
  await mkdir(path.join(cwd, 'audit'));
  await writeFile(
    path.join(cwd, 'audit', `${receipt.receiptId}.json`),
    JSON.stringify(receipt)
  );
  await writeFile(path.join(cwd, 'policy.json'), JSON.stringify(policy));
  await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
  const exportArgs = [
    'export',
    receipt.receiptId,
    '--audit-dir',
    'audit',
    '--policy',
    'policy.json',
  ];
  const run = (args) =>
    runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  return { cwd, home, exportArgs, run };
}

async function reportFixture(t) {
  const { cwd, home } = await layout();
  t.after(() => rm(cwd, { recursive: true, force: true }));
  t.after(() => rm(home, { recursive: true, force: true }));
  const file = (...parts) => path.join(cwd, ...parts);
  const run = (...args) =>
    runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  const report = (...args) => run('report', ...args, '--from', 'current');
  const read = (...parts) => readFile(file(...parts), 'utf8');
  const write = (name, value) => writeFile(file(name), JSON.stringify(value));
  await write('policy.json', policy);

  async function batch(image, receipt, dir = 'current') {
    const audit = dir + '-audit';
    await mkdir(file(audit));
    await write(path.join(audit, receipt.receiptId + '.json'), receipt);
    await writeFile(file('skills.v5'), image.bytes);
    return run(
      'export',
      '--all',
      '--audit-dir',
      audit,
      '--policy',
      'policy.json',
      '--pack-ref',
      'hiveforensicsai/refund-notes@1.0.0',
      '--redact',
      '--out',
      dir
    );
  }
  return { cwd, home, file, read, write, batch, report };
}

test('receipt report shows cited spans, omits caller details and detects edited HTML', async (t) => {
  const { cwd, file, read, batch, report } = await reportFixture(t);
  const image = imageWith();
  const receipt = queryReceipt(image);
  await batch(image, receipt);
  const args = ['--pack', 'skills.v5'];
  const counts = await report(
    '--out',
    'review.html',
    '--title',
    '<Audit & Review>',
    ...args
  );
  assert.deepEqual(counts, { verified: 1, failed: 0, redacted: 1 });
  const html = await read('review.html');
  for (const text of [
    '&lt;Audit &amp; Review&gt;',
    receipt.receiptId,
    'billing',
    sha256(image.bytes),
    image.stateRoot,
    'skills/SKILL.md',
    'bytes [0, 7)',
    'hiveforensicsai/refund-notes@1.0.0',
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /box:reader|run-1|mcp|<script/i);
  assert.equal(html.includes(cwd), false);
  const verify = () => report('verify', '--report', 'review.html', ...args);
  await verify();
  await assert.rejects(
    report('--out', 'review.html', ...args),
    /Refusing to overwrite/
  );
  assert.equal(await read('review.html'), html);
  await writeFile(file('review.html'), html.replace('billing', 'changed'));
  await assert.rejects(verify(), /Report does not match/);
});

test('receipt report marks a changed bundle or missing image as failed', async (t) => {
  const { file, read, batch, report } = await reportFixture(t);
  const image = imageWith();
  const { entries } = await batch(image, queryReceipt(image));
  const filename = entries[0].file;
  const original = await read('current', filename);
  for (const [name, pack, reason] of [
    ['missing.html', 'absent.v5', /No supplied image/],
    ['changed.html', 'skills.v5', /does not match the export manifest/],
  ]) {
    if (name === 'changed.html')
      await writeFile(file('current', filename), original + ' ');
    const args = ['--pack', pack];
    assert.equal((await report('--out', name, ...args)).failed, 1);
    const html = await read(name);
    assert.match(html, /Failed/);
    assert.match(html, reason);
    await assert.rejects(
      report('verify', '--report', name, ...args),
      /failed verification/
    );
  }
});

test('receipt report compares added receipts and changed pins with the previous export', async (t) => {
  const { batch, read, report } = await reportFixture(t);
  const old = imageWith('older billing policy');
  await batch(old, queryReceipt(old), 'prior');
  const image = imageWith('current billing policy');
  const receipt = queryReceiptWithId(image, 'qr_000000000000000000000034');
  await batch(image, receipt);
  const args = ['--previous', 'prior', '--pack', 'skills.v5'];
  const counts = await report('--out', 'changes.html', ...args);
  assert.equal(counts.verified, 1);
  const changes = (await read('changes.html'))
    .split('<section>')[1]
    .split('</section>')[0];
  for (const value of [
    receipt.receiptId,
    sha256(old.bytes),
    sha256(image.bytes),
  ])
    assert.ok(changes.includes(value), value);
  await report('verify', '--report', 'changes.html', ...args);
});

test('receipt report replays the cache even when a changed bundle matches its manifest', async (t) => {
  const { home, read, write, batch, report } = await reportFixture(t);
  const image = imageWith();
  const manifest = await batch(image, queryReceipt(image));
  const cached = cachePath(home, sha256(image.bytes));
  await mkdir(path.dirname(cached), { recursive: true });
  await writeFile(cached, image.bytes);
  assert.equal((await report('--out', 'good.html')).verified, 1);
  await report('verify', '--report', 'good.html');

  const entry = manifest.entries[0];
  const bundle = JSON.parse(await read('current', entry.file));
  bundle.receipt.returned[0].end = image.bytes.length + 1;
  await write(path.join('current', entry.file), bundle);
  entry.bundleSha256 = 'sha256-' + sha256(JSON.stringify(bundle));
  await write('current/manifest.json', manifest);
  assert.equal((await report('--out', 'bad.html')).failed, 1);
  await assert.rejects(
    report('verify', '--report', 'bad.html'),
    /failed verification/
  );
});

test('receipt report withholds private-looking questions and titles', async (t) => {
  const { read, batch, report } = await reportFixture(t);
  const image = imageWith();
  const query = 'FROM chunk SEARCH "/Users/example/private" LIMIT 5';
  await batch(
    image,
    queryReceiptWithId(image, 'qr_000000000000000000000035', query)
  );
  const counts = await report(
    '--pack',
    'skills.v5',
    '--out',
    'safe.html',
    '--title',
    'Token=sample-value'
  );
  assert.equal(counts.verified, 1);
  const html = await read('safe.html');
  assert.match(html, /\[withheld\]/);
  assert.doesNotMatch(html, /Users|private|sample-value/);
  assert.match(html, /No cited passages/);
});

test('receipt hard-link failures give a safe alternative without publishing', async () => {
  const { cwd, home, exportArgs, run } = await outputFixture();
  const original = fsPromises.link;
  try {
    let code = 'EPERM';
    fsPromises.link = async () => {
      throw Object.assign(new Error('link failed'), { code, syscall: 'link' });
    };
    syncBuiltinESMExports();
    const before = (await readdir(cwd)).sort();
    const args = [...exportArgs, '--out', 'result.json'];
    await assert.rejects(
      () => run(args),
      /EPERM.*hard links.*omit --out.*stdout/
    );
    code = 'ENOTSUP';
    await assert.rejects(
      () =>
        run(['export', '--all', ...exportArgs.slice(2), '--out', 'results']),
      (error) => {
        assert.match(error.message, /ENOTSUP.*hard links/);
        assert.doesNotMatch(error.message, /omit --out/);
        return true;
      }
    );
    code = 'ENOSPC';
    await assert.rejects(() => run(args), { code: 'ENOSPC' });
    assert.deepEqual((await readdir(cwd)).sort(), before);
    let output;
    await runReceiptCli(exportArgs, {
      core,
      cwd,
      homeDir: home,
      print: (text) => {
        output = text;
      },
    });
    assert.equal(JSON.parse(output).receipt.receiptId, exportArgs[1]);
    await writeFile(path.join(cwd, 'bundle.json'), output);
    code = 'EACCES';
    const cite = ['cite', 'bundle.json', '--pack', 'skills.v5'];
    await assert.rejects(
      () => run([...cite, '--out', 'citation.json']),
      /EACCES.*omit --out/
    );
    await run(cite);
  } finally {
    fsPromises.link = original;
    syncBuiltinESMExports();
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

for (const action of ['export', 'cite', 'batch']) {
  test(`${action} preserves a competing output created at publication`, async () => {
    const { cwd, home, exportArgs, run } = await outputFixture();
    const original = { rename: fsPromises.rename, link: fsPromises.link };
    const target = path.join(
      cwd,
      action === 'batch' ? 'results/manifest.json' : 'result.json'
    );
    const winner = 'a concurrent export owns this output\n';
    let injected = false;
    try {
      let args = [...exportArgs, '--out', 'result.json'];
      if (action === 'cite') {
        await run([...exportArgs, '--out', 'bundle.json']);
        args = [
          'cite',
          'bundle.json',
          '--pack',
          'skills.v5',
          '--out',
          'result.json',
        ];
      } else if (action === 'batch') {
        args = [
          'export',
          '--all',
          '--audit-dir',
          'audit',
          '--policy',
          'policy.json',
          '--out',
          'results',
        ];
      }
      for (const operation of ['rename', 'link']) {
        fsPromises[operation] = async (source, destination) => {
          if (destination === target && !injected) {
            injected = true;
            await writeFile(target, winner, { flag: 'wx' });
          }
          return original[operation](source, destination);
        };
      }
      syncBuiltinESMExports();
      await assert.rejects(() => run(args), /Refusing to overwrite/);
      assert.equal(injected, true);
      assert.equal(await readFile(target, 'utf8'), winner);
      const remaining = await readdir(path.dirname(target));
      assert.equal(
        remaining.some((name) => name.endsWith('.next')),
        false
      );
      if (action === 'batch') assert.deepEqual(remaining, ['manifest.json']);
    } finally {
      Object.assign(fsPromises, original);
      syncBuiltinESMExports();
      await rm(cwd, { recursive: true, force: true });
      await rm(home, { recursive: true, force: true });
    }
  });
}

test('concurrent exports in one process publish exactly one complete bundle', async () => {
  const { cwd, home, exportArgs, run } = await outputFixture();
  try {
    const args = [...exportArgs, '--out', 'result.json'];
    const results = await Promise.allSettled([run(args), run(args)]);
    assert.equal(
      results.filter((result) => result.status === 'fulfilled').length,
      1
    );
    assert.equal(
      results.filter((result) => result.status === 'rejected').length,
      1
    );
    assert.equal(
      (await run(['verify', 'result.json', '--pack', 'skills.v5'])).ok,
      true
    );
    assert.equal(
      (await readdir(cwd)).some((name) => name.endsWith('.next')),
      false
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('export writes a bundle that verifies against the image file', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const lines = [];
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--pack-ref',
        'hiveforensicsai/refund-notes@1.0.0',
        '--out',
        'refund.receipt.json',
      ],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    const bundle = JSON.parse(
      await readFile(path.join(cwd, 'refund.receipt.json'), 'utf8')
    );
    assert.equal(bundle.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
    assert.equal(bundle.receipt.caller.agentId, 'mcp');
    const report = await runReceiptCli(
      ['verify', 'refund.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.ok, true);
    assert.equal(report.integrity, 'record-and-replay');
    assert.equal(lines.length, 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('export and cite refuse to overwrite an existing --out file', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const exportArgs = [
      'export',
      receipt.receiptId,
      '--audit-dir',
      'audit',
      '--policy',
      'policy.json',
    ];
    const run = (args) =>
      runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });

    await writeFile(path.join(cwd, 'bundle.json'), 'previous bundle\n');
    await assert.rejects(
      () => run([...exportArgs, '--out', 'bundle.json']),
      /Refusing to overwrite/
    );
    assert.equal(
      await readFile(path.join(cwd, 'bundle.json'), 'utf8'),
      'previous bundle\n'
    );

    await run([...exportArgs, '--out', 'fresh.json']);
    const report = await run(['verify', 'fresh.json', '--pack', 'skills.v5']);
    assert.equal(report.ok, true);

    await writeFile(path.join(cwd, 'answer.json'), 'previous answer\n');
    await assert.rejects(
      () =>
        run([
          'cite',
          'fresh.json',
          '--pack',
          'skills.v5',
          '--out',
          'answer.json',
        ]),
      /Refusing to overwrite/
    );
    assert.equal(
      await readFile(path.join(cwd, 'answer.json'), 'utf8'),
      'previous answer\n'
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('export reads a policy and config saved with a UTF-8 byte order mark', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `\uFEFF${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `\uFEFF${JSON.stringify(policy)}\n`
    );
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `\uFEFF${JSON.stringify({ auditDir: path.join(cwd, 'audit'), mounts: [] })}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--config',
        'knolo-mcp.json',
        '--policy',
        'policy.json',
        '--out',
        'bom.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const text = await readFile(path.join(cwd, 'bom.receipt.json'), 'utf8');
    const bundle = JSON.parse(text);
    assert.deepEqual(bundle.policy, policy);
    await writeFile(path.join(cwd, 'bom.receipt.json'), `\uFEFF${text}`);
    const report = await runReceiptCli(
      ['verify', 'bom.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.ok, true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('redacted export drops the caller and still verifies', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--redact',
        '--out',
        'redacted.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const bundle = JSON.parse(
      await readFile(path.join(cwd, 'redacted.receipt.json'), 'utf8')
    );
    assert.equal(bundle.redacted.caller, true);
    assert.equal(bundle.receipt.caller, undefined);
    assert.equal(bundle.receipt.recordDigest, undefined);
    assert.match(bundle.receipt.query, /billing/);
    const report = await runReceiptCli(
      ['verify', 'redacted.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.redactedCaller, true);
    assert.equal(report.decision, 'allow');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('config mismatch and a missing evidence principal write nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = evidenceReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const config = {
      agentId: 'mcp',
      auditDir: path.join(cwd, 'audit'),
      mounts: [
        {
          id: 'skills',
          path: path.join(cwd, 'skills.v5'),
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath: path.join(cwd, 'policy.json'),
          agents: ['mcp'],
          principal: 'box:reader',
        },
      ],
    };
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `${JSON.stringify(config)}\n`
    );
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            receipt.receiptId,
            '--config',
            'knolo-mcp.json',
            '--out',
            'missing.receipt.json',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /needs --principal/
    );
    await assert.rejects(
      () => readFile(path.join(cwd, 'missing.receipt.json'), 'utf8'),
      { code: 'ENOENT' }
    );
    const report = await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--config',
        'knolo-mcp.json',
        '--principal',
        'box:reader',
        '--out',
        'evidence.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(report.type, 'knolo-mcp-evidence-receipt-v1');
    const verified = await runReceiptCli(
      ['verify', 'evidence.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(verified.toolReplayed, false);

    const badPolicy = { version: 1, default: 'allow', rules: [] };
    await writeFile(
      path.join(cwd, 'bad-policy.json'),
      `${JSON.stringify(badPolicy)}\n`
    );
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            receipt.receiptId,
            '--config',
            'knolo-mcp.json',
            '--policy',
            'bad-policy.json',
            '--principal',
            'box:reader',
            '--out',
            'bad.receipt.json',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /Nothing was written/
    );
    await assert.rejects(
      () => readFile(path.join(cwd, 'bad.receipt.json'), 'utf8'),
      { code: 'ENOENT' }
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('verify and cite each read the lockfile cache once', async (t) => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    await mkdir(path.join(cwd, 'audit'));
    await writeFile(
      path.join(cwd, 'audit', `${receipt.receiptId}.json`),
      `${JSON.stringify(receipt)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    const digest = sha256(image.bytes);
    const cached = cachePath(home, digest);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `${JSON.stringify({
        packs: {
          'hiveforensicsai/refund-notes': {
            version: '1.0.0',
            sha256: digest,
            stateRoot: image.stateRoot,
          },
        },
      })}\n`
    );
    await runReceiptCli(
      [
        'export',
        receipt.receiptId,
        '--audit-dir',
        'audit',
        '--policy',
        'policy.json',
        '--pack-ref',
        'hiveforensicsai/refund-notes@1.0.0',
        '--out',
        'refund.receipt.json',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );
    const { default: fs } = await import('node:fs/promises');
    const { syncBuiltinESMExports } = await import('node:module');
    const reader = t.mock.method(fs, 'readFile');
    syncBuiltinESMExports();
    try {
      const reads = [];
      const ref = 'hiveforensicsai/refund-notes@1.0.0';
      for (const action of ['verify', 'cite']) {
        reader.mock.resetCalls();
        const report = await runReceiptCli(
          [action, 'refund.receipt.json', '--pack', ref],
          { core, cwd, homeDir: home, print: () => {} }
        );
        assert.equal((report.pack ?? report).byteSha256, digest);
        reads.push(
          reader.mock.calls.filter((call) => call.arguments[0] === cached).length
        );
      }
      assert.deepEqual(reads, [1, 1]);
    } finally {
      reader.mock.restore();
      syncBuiltinESMExports();
    }
    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'verify',
            'refund.receipt.json',
            '--pack',
            'https://example.test/skills.v5',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /does not contact a registry/
    );
    const source = await readFile(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../bin/receipt.mjs'
      ),
      'utf8'
    );
    assert.equal(source.includes('@knolo/box'), false);
    assert.equal(source.includes('@knolo/mcp'), false);
    assert.equal(source.includes('runHubAdd'), false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('receipt help says a receipt is an integrity check', () => {
  const result = spawnSync(process.execPath, [cliPath, 'receipt', '--help'], {
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /A receipt is an integrity check/);
  assert.match(result.stdout, /does not contact a registry/);
  assert.match(result.stdout, /does not replay the tool/);
  assert.match(result.stdout, /knolo-verified-answer-v1/);
  assert.match(result.stdout, /does not cover an answer sentence/);
});

async function exportQuery(cwd, home, { packRef = true } = {}) {
  const image = imageWith();
  const receipt = queryReceipt(image);
  await mkdir(path.join(cwd, 'audit'));
  await writeFile(
    path.join(cwd, 'audit', `${receipt.receiptId}.json`),
    `${JSON.stringify(receipt)}\n`
  );
  await writeFile(path.join(cwd, 'policy.json'), `${JSON.stringify(policy)}\n`);
  await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
  const args = [
    'export',
    receipt.receiptId,
    '--audit-dir',
    'audit',
    '--policy',
    'policy.json',
    '--out',
    'refund.receipt.json',
  ];
  if (packRef) args.push('--pack-ref', 'hiveforensicsai/refund-notes@1.0.0');
  await runReceiptCli(args, { core, cwd, homeDir: home, print: () => {} });
  return image;
}

test('verify and cite check the reference before opening the cached image', async () => {
  const { cwd, home } = await layout();
  try {
    const image = await exportQuery(cwd, home);
    const entry = {
      version: '1.0.0',
      sha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
    };
    const packs = {
      'hiveforensicsai/refund-notes': entry,
      'hiveforensicsai/other': entry,
    };
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      JSON.stringify({ packs })
    );
    const run = (action, pack) =>
      runReceiptCli([action, 'refund.receipt.json', '--pack', pack], {
        core,
        cwd,
        homeDir: home,
        print: () => {},
      });
    const ref = 'hiveforensicsai/refund-notes@1.0.0';
    for (const action of ['verify', 'cite']) {
      await assert.rejects(
        run(action, 'hiveforensicsai/other@1.0.0'),
        /pack reference does not match --pack/
      );
      await assert.rejects(
        run(action, ref),
        new RegExp(
          `not in the local cache[.] Receipt ${action} does not contact a registry`
        )
      );
      await assert.rejects(run(action, './missing.v5'), { code: 'ENOENT' });
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite prints a verified answer and leaves the bundle unchanged', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home);
    const bundlePath = path.join(cwd, 'refund.receipt.json');
    const before = await readFile(bundlePath);
    const lines = [];
    const answer = await runReceiptCli(
      [
        'cite',
        'refund.receipt.json',
        '--pack',
        'skills.v5',
        '--out',
        'answer.json',
      ],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    assert.equal(answer.version, 'knolo-verified-answer-v1');
    assert.equal(answer.bundleSha256, `sha256-${sha256(before)}`);
    assert.equal(
      answer.pack.byteSha256,
      sha256(await readFile(path.join(cwd, 'skills.v5')))
    );
    assert.match(answer.pack.stateRoot, /^sha256-[a-f0-9]{64}$/);
    assert.equal(answer.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
    assert.equal(answer.receipt, undefined);
    assert.notEqual(answer.version, 'knolo-receipt-bundle-v1');
    assert.equal((await readFile(bundlePath)).equals(before), true);
    const written = JSON.parse(
      await readFile(path.join(cwd, 'answer.json'), 'utf8')
    );
    assert.deepEqual(written, answer);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).version, 'knolo-verified-answer-v1');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite omits reference when the bundle has none', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home, { packRef: false });
    const answer = await runReceiptCli(
      ['cite', 'refund.receipt.json', '--pack', 'skills.v5'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(Object.hasOwn(answer.pack, 'reference'), false);
    assert.equal(answer.version, 'knolo-verified-answer-v1');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite exits non-zero and writes nothing when the bundle is tampered', async () => {
  const { cwd, home } = await layout();
  try {
    await exportQuery(cwd, home);
    const bundlePath = path.join(cwd, 'refund.receipt.json');
    const original = await readFile(bundlePath, 'utf8');
    await writeFile(bundlePath, original.replace('billing', 'billinx'));
    const result = spawnSync(
      process.execPath,
      [
        cliPath,
        'receipt',
        'cite',
        'refund.receipt.json',
        '--pack',
        'skills.v5',
        '--out',
        'answer.json',
      ],
      { cwd, encoding: 'utf8' }
    );
    assert.notEqual(result.status, 0, result.stdout);
    assert.equal(result.stdout, '');
    await assert.rejects(access(path.join(cwd, 'answer.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

function queryReceiptWithId(
  image,
  receiptId,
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
    receiptId,
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: `run-${receiptId.slice(-4)}` },
    query: expression,
    match: hit ? 'all' : 'none',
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

test('batch export (--all) on an empty auditDir writes an empty manifest', async () => {
  const { cwd, home } = await layout();
  try {
    await mkdir(path.join(cwd, 'empty-audit'));
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    const lines = [];
    const manifest = await runReceiptCli(
      [
        'export',
        '--all',
        '--audit-dir',
        'empty-audit',
        '--policy',
        'policy.json',
        '--out',
        'exported',
      ],
      { core, cwd, homeDir: home, print: (line) => lines.push(line) }
    );
    assert.equal(manifest.version, 'knolo-receipt-export-manifest-v1');
    assert.equal(manifest.exportedCount, 0);
    assert.equal(manifest.skippedCount, 0);
    assert.deepEqual(manifest.entries, []);
    assert.deepEqual(manifest.skipped, []);
    const diskManifest = JSON.parse(
      await readFile(path.join(cwd, 'exported', 'manifest.json'), 'utf8')
    );
    assert.deepEqual(diskManifest, manifest);
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).exportedCount, 0);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export (--all) exports query receipts, skips mixed record types, honors --redact, and verifies every bundle', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith('billing refund policy note');
    const q1 = queryReceiptWithId(image, 'qr_000000000000000000000001');
    const q2 = queryReceiptWithId(
      image,
      'qr_000000000000000000000002',
      'FROM chunk SEARCH "refund" LIMIT 5'
    );
    const ev = evidenceReceipt(image);
    const auditDir = path.join(cwd, 'audit');
    await mkdir(path.join(auditDir, 'nested-subdir'), { recursive: true });
    await writeFile(
      path.join(auditDir, `${q1.receiptId}.json`),
      `\uFEFF${JSON.stringify(q1)}\n`
    );
    await writeFile(
      path.join(auditDir, `${q2.receiptId}.json`),
      `${JSON.stringify(q2)}\n`
    );
    await writeFile(
      path.join(auditDir, `${ev.receiptId}.json`),
      `${JSON.stringify(ev)}\n`
    );
    await writeFile(
      path.join(auditDir, 'legacy-v4.json'),
      `${JSON.stringify({ version: 'receipt-v1', query: 'old' })}\n`
    );
    await writeFile(path.join(auditDir, 'notes.txt'), 'ignore me\n');
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const config = {
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: path.join(cwd, 'skills.v5'),
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath: path.join(cwd, 'policy.json'),
          agents: ['mcp'],
          principal: 'box:reader',
        },
      ],
    };
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `${JSON.stringify(config)}\n`
    );

    const manifest = await runReceiptCli(
      [
        'export',
        '--all',
        '--config',
        'knolo-mcp.json',
        '--pack-ref',
        'hiveforensicsai/refund-notes@1.0.0',
        '--redact',
        '--out',
        'batch-out',
      ],
      { core, cwd, homeDir: home, print: () => {} }
    );

    assert.equal(manifest.version, 'knolo-receipt-export-manifest-v1');
    assert.equal(manifest.redactedCaller, true);
    assert.equal(manifest.exportedCount, 2);
    assert.equal(manifest.skippedCount, 4);
    assert.deepEqual(
      manifest.entries.map((e) => e.receiptId),
      ['qr_000000000000000000000001', 'qr_000000000000000000000002']
    );
    const skippedByFile = new Map(manifest.skipped.map((s) => [s.file, s]));
    assert.equal(
      skippedByFile.get(`${ev.receiptId}.json`)?.reason,
      'non-query-receipt'
    );
    assert.equal(
      skippedByFile.get(`${ev.receiptId}.json`)?.version,
      'knolo-mcp-evidence-receipt-v1'
    );
    assert.equal(
      skippedByFile.get('legacy-v4.json')?.reason,
      'non-query-receipt'
    );
    assert.equal(skippedByFile.get('legacy-v4.json')?.version, 'receipt-v1');
    assert.equal(skippedByFile.get('notes.txt')?.reason, 'non-json');
    assert.equal(skippedByFile.get('nested-subdir')?.reason, 'directory');

    for (const entry of manifest.entries) {
      const bundlePath = path.join(cwd, 'batch-out', entry.file);
      const raw = await readFile(bundlePath);
      assert.equal(entry.bundleSha256, `sha256-${sha256(raw)}`);
      const bundle = JSON.parse(raw.toString('utf8'));
      assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
      assert.equal(bundle.redacted.caller, true);
      assert.equal(bundle.receipt.caller, undefined);
      assert.equal(bundle.receipt.recordDigest, undefined);
      const report = await runReceiptCli(
        ['verify', path.join('batch-out', entry.file), '--pack', 'skills.v5'],
        { core, cwd, homeDir: home, print: () => {} }
      );
      assert.equal(report.ok, true);
      assert.equal(report.redactedCaller, true);
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export (--all) fails closed and writes nothing when any qualifying query receipt fails', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith('billing note');
    const validQ = queryReceiptWithId(image, 'qr_00000000000000000000000a');
    const tamperedQ = queryReceiptWithId(image, 'qr_00000000000000000000000b');
    tamperedQ.query = 'FROM chunk SEARCH "tampered" LIMIT 5';
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    await writeFile(
      path.join(auditDir, `${validQ.receiptId}.json`),
      `${JSON.stringify(validQ)}\n`
    );
    await writeFile(
      path.join(auditDir, `${tamperedQ.receiptId}.json`),
      `${JSON.stringify(tamperedQ)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'skills.v5'), image.bytes);
    const config = {
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: path.join(cwd, 'skills.v5'),
          sha256: sha256(image.bytes),
          stateRoot: image.stateRoot,
          policyPath: path.join(cwd, 'policy.json'),
          agents: ['mcp'],
          principal: 'box:reader',
        },
      ],
    };
    await writeFile(
      path.join(cwd, 'knolo-mcp.json'),
      `${JSON.stringify(config)}\n`
    );

    const result = spawnSync(
      process.execPath,
      [
        cliPath,
        'receipt',
        'export',
        '--all',
        '--config',
        'knolo-mcp.json',
        '--out',
        'should-not-exist',
      ],
      { cwd, encoding: 'utf8' }
    );
    assert.notEqual(result.status, 0, result.stdout);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Nothing was written/);
    await assert.rejects(access(path.join(cwd, 'should-not-exist')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export (--all) rejects corrupted query receipt JSON and writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith('billing note');
    const validQ = queryReceiptWithId(image, 'qr_00000000000000000000000c');
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    await writeFile(
      path.join(auditDir, `${validQ.receiptId}.json`),
      `${JSON.stringify(validQ)}\n`
    );
    await writeFile(
      path.join(auditDir, 'qr_00000000000000000000000d.json'),
      '{ not valid json'
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );

    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            '--all',
            '--audit-dir',
            'audit',
            '--policy',
            'policy.json',
            '--out',
            'out-dir',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /Nothing was written/
    );
    await assert.rejects(access(path.join(cwd, 'out-dir')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('batch export (--all) enforces --out, --principal, and non-file target checks without writing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith('billing note');
    const q1 = queryReceiptWithId(image, 'qr_00000000000000000000000e');
    const auditDir = path.join(cwd, 'audit');
    await mkdir(auditDir);
    await writeFile(
      path.join(auditDir, `${q1.receiptId}.json`),
      `${JSON.stringify(q1)}\n`
    );
    await writeFile(
      path.join(cwd, 'policy.json'),
      `${JSON.stringify(policy)}\n`
    );
    await writeFile(path.join(cwd, 'existing-file'), 'keep me\n');

    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            '--all',
            '--audit-dir',
            'audit',
            '--policy',
            'policy.json',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /requires --out/
    );

    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            '--all',
            '--audit-dir',
            'audit',
            '--policy',
            'policy.json',
            '--out',
            'existing-file',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /not a directory/
    );
    assert.equal(
      await readFile(path.join(cwd, 'existing-file'), 'utf8'),
      'keep me\n'
    );

    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'export',
            '--all',
            '--audit-dir',
            'audit',
            '--policy',
            'policy.json',
            '--principal',
            'box:other',
            '--out',
            'principal-mismatch',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /does not match --principal/
    );
    await assert.rejects(access(path.join(cwd, 'principal-mismatch')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('cite and verify accept UTF-8 BOM receipt bundles and lockfiles while hashing exact bytes', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith();
    const receipt = queryReceipt(image);
    const digestHex = sha256(image.bytes);
    const cached = cachePath(home, digestHex);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `\uFEFF${JSON.stringify({
        packs: {
          'hiveforensicsai/billing': {
            version: '1.0.0',
            sha256: digestHex,
            stateRoot: image.stateRoot,
          },
        },
      })}\n`
    );
    const bundle = {
      version: 'knolo-receipt-bundle-v1',
      type: 'openclaw-knolo-query-v1',
      pack: {
        byteSha256: digestHex,
        stateRoot: image.stateRoot,
        reference: 'hiveforensicsai/billing@1.0.0',
      },
      principal: 'box:reader',
      policy,
      redacted: null,
      receipt,
    };
    const rawBundle = Buffer.from(
      `\uFEFF${JSON.stringify(bundle, null, 2)}\n`,
      'utf8'
    );
    const bundleFile = path.join(cwd, 'bom.receipt.json');
    await writeFile(bundleFile, rawBundle);

    const verified = await runReceiptCli(
      ['verify', bundleFile, '--pack', 'hiveforensicsai/billing@1.0.0'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(verified.ok, true);

    const cited = await runReceiptCli(
      ['cite', bundleFile, '--pack', 'hiveforensicsai/billing@1.0.0'],
      { core, cwd, homeDir: home, print: () => {} }
    );
    assert.equal(cited.bundleSha256, `sha256-${sha256(rawBundle)}`);
    assert.equal(cited.pack.reference, 'hiveforensicsai/billing@1.0.0');

    await assert.rejects(
      () =>
        runReceiptCli(
          [
            'cite',
            path.join(cwd, 'missing.receipt.json'),
            '--pack',
            'hiveforensicsai/billing@1.0.0',
          ],
          { core, cwd, homeDir: home, print: () => {} }
        ),
      /Receipt bundle was not found/
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
