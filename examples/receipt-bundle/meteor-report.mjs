// Four synthetic observations give opposite conclusions depending on grouping.
// The receipt checks the retrieval. We separately recompute the table.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as core from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';

const [action, directory] = process.argv.slice(2);
if (!directory || !['create', 'check'].includes(action)) {
  throw new Error('Usage: node meteor-report.mjs <create|check> <directory>');
}
const cwd = path.resolve(directory);
const file = (name) => path.join(cwd, name);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function create() {
  await mkdir(cwd, { mode: 0o700 });
  const principal = 'lab:reader';
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const image = core.createKnowledgeImageV5({
    actor: 'meteor-lab',
    policy,
    objects: [
      ['A', 'bright', 9, 10],
      ['B', 'bright', 72, 90],
      ['A', 'faint', 18, 90],
      ['B', 'faint', 1, 10],
    ].map(([detector, light, found, total]) => ({
      kind: 'chunk',
      meta: { path: `${detector}-${light}.json` },
      bytes: Buffer.from(
        JSON.stringify({ meteors: { detector, light, found, total } })
      ),
    })),
  });
  await writeFile(file('meteors.v5'), image.bytes, { flag: 'wx' });
  await writeFile(file('policy.json'), JSON.stringify(policy), { flag: 'wx' });
  const service = await KnoloOpenClawService.create({
    auditDir: file('audit'),
    mounts: [
      {
        id: 'meteors',
        path: file('meteors.v5'),
        policyPath: file('policy.json'),
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        agents: ['observer'],
        principal,
      },
    ],
  });
  const result = await service.search(
    { query: 'meteors', limit: 4 },
    { agentId: 'observer' }
  );
  assert.equal(result.hits.length, 4);
  await runReceiptCli(
    [
      'export',
      result.receipts[0].receiptId,
      '--audit-dir',
      'audit',
      '--policy',
      'policy.json',
      '--out',
      'query.json',
    ],
    { cwd, core, print: () => {} }
  );
}

async function render() {
  const raw = await readFile(file('query.json'));
  const bytes = await readFile(file('meteors.v5'));
  let citation;
  const answer = await runReceiptCli(
    ['cite', 'query.json', '--pack', 'meteors.v5', '--format', 'markdown'],
    {
      cwd,
      core,
      print: (text) => {
        citation = text;
      },
    }
  );
  assert.equal(answer.bundleSha256, `sha256-${sha256(raw)}`);
  assert.equal(answer.pack.byteSha256, sha256(bytes));

  // Use only the byte ranges returned to the observer.
  const image = core.mountKnowledgeImageV5(bytes);
  const { returned } = JSON.parse(raw).receipt;
  const rows = returned.map(({ objectId, start, end }) => {
    const object = image.objects.find((item) => item.id === objectId);
    return JSON.parse(Buffer.from(object.bytes.subarray(start, end))).meteors;
  });
  assert.equal(rows.length, 4);
  function rate(detector, light) {
    const sample = rows.filter(
      (r) => r.detector === detector && (!light || r.light === light)
    );
    assert.equal(sample.length, light ? 1 : 2);
    const found = sample.reduce((n, row) => n + row.found, 0);
    const total = sample.reduce((n, row) => n + row.total, 0);
    assert.ok(Number.isSafeInteger(found) && found >= 0);
    assert.ok(Number.isSafeInteger(total) && total > 0 && found <= total);
    return { found, total, fraction: found / total };
  }
  const table = ['bright', 'faint', undefined].map((light) => {
    const a = rate('A', light);
    const b = rate('B', light);
    assert.ok(light ? a.fraction > b.fraction : a.fraction < b.fraction);
    return [a, b];
  });
  assert.ok(table[0][1].total > table[0][0].total);
  const format = ({ found, total, fraction }) =>
    `${found}/${total} (${Math.round(100 * fraction)}%)`;
  const labels = ['Bright', 'Faint', 'Pooled'];
  return [
    '# Detecting synthetic meteors',
    '',
    '| Signals | Detector A | Detector B |',
    '| --- | ---: | ---: |',
    ...table.map(
      ([a, b], i) => `| ${labels[i]} | ${format(a)} | ${format(b)} |`
    ),
    '',
    'Detector A catches a larger fraction in each group. Detector B sees more',
    'bright signals, which reverses the comparison when we pool the observations.',
    '',
    citation,
    '',
  ].join('\n');
}

if (action === 'create') await create();
const report = await render();
if (action === 'create') {
  await writeFile(file('report.md'), report, { flag: 'wx' });
  process.stdout.write(report);
} else {
  assert.equal(
    await readFile(file('report.md'), 'utf8'),
    report,
    'Report differs from the replay.'
  );
  console.log('The table and citation match the replay.');
}
