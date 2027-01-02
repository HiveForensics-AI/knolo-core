import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runDriftCli } from '../bin/drift.mjs';

const core = await import(
  pathToFileURL(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../core/dist/index.js'
    )
  ).href
);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

async function writeSources(dir, reviewBy, body) {
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'policy.md'),
    [
      '---',
      `review_by: ${reviewBy}`,
      'owner: records',
      'source: handbook.md',
      '---',
      '',
      body,
      '',
    ].join('\n')
  );
}

test('drift reports changed sources, overdue claims, newer packs, and previous status', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-drift-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(dir, { recursive: true, force: true });
  });
  const sources = path.join(dir, 'docs');
  await writeSources(sources, '2026-11-30', 'Closed files stay seven years.');
  await writeFile(
    path.join(dir, 'knolo.lock.json'),
    `${JSON.stringify(
      {
        registry: 'https://hub.knolo.dev',
        packs: {
          'hiveforensicsai/legal-starter': {
            version: '1.0.0',
            sha256: 'a'.repeat(64),
            history: [
              {
                version: '0.9.0',
                sha256: 'b'.repeat(64),
                replacedAt: '2027-01-12T00:00:00.000Z',
              },
            ],
          },
        },
      },
      null,
      2
    )}\n`
  );

  const firstOut = path.join(dir, 'out-1');
  const first = await runDriftCli(
    [
      '--month',
      '2027-01',
      '--as-of',
      '2027-01-31',
      '--sources',
      sources,
      '--offline',
      '--out',
      firstOut,
    ],
    {
      core,
      cwd: dir,
      print: () => {},
      now: () => new Date('2027-02-01T00:00:00Z'),
    }
  );
  assert.equal(first.report.baseline, true);
  assert.equal(first.report.packs.registry, 'not checked');
  assert.ok(
    first.report.findings.some((item) => item.kind === 'claim-expired')
  );
  assert.ok(first.report.findings.some((item) => item.kind === 'pin-changed'));

  await writeSources(sources, '2026-11-30', 'Closed files stay eight years.');
  const secondOut = path.join(dir, 'out-2');
  let fetched = false;
  const second = await runDriftCli(
    [
      '--month',
      '2027-01',
      '--as-of',
      '2027-01-31',
      '--sources',
      sources,
      '--previous',
      path.join(firstOut, 'drift.json'),
      '--out',
      secondOut,
    ],
    {
      core,
      cwd: dir,
      print: () => {},
      fetchImpl: async (url) => {
        fetched = true;
        const href = String(url);
        const body = href.endsWith('/1.0.0')
          ? {
              name: 'hiveforensicsai/legal-starter',
              version: '1.0.0',
              sha256: 'a'.repeat(64),
              url: 'https://blob.example.test/pack.knolo',
              sizeBytes: 128,
            }
          : {
              name: 'hiveforensicsai/legal-starter',
              latest: {
                version: '1.1.0',
                sha256: 'c'.repeat(64),
                url: 'https://blob.example.test/latest.knolo',
              },
            };
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(body),
        };
      },
    }
  );
  assert.equal(second.report.baseline, false);
  assert.ok(second.report.sources.changed.includes('policy.md'));
  assert.ok(
    second.report.findings.some(
      (item) => item.kind === 'source-changed' && item.status === 'new'
    )
  );
  assert.ok(
    second.report.findings.some(
      (item) => item.kind === 'claim-expired' && item.status === 'still-open'
    )
  );
  assert.equal(fetched, true);
  assert.ok(second.report.findings.some((item) => item.kind === 'pack-newer'));

  const html = await readFile(path.join(secondOut, 'drift.html'), 'utf8');
  assert.match(html, /Knolo drift report/);
  assert.doesNotMatch(html, /<script src=/);

  const offlineAgain = await runDriftCli(
    [
      '--month',
      '2027-01',
      '--as-of',
      '2027-01-31',
      '--sources',
      sources,
      '--previous',
      path.join(firstOut, 'drift.json'),
      '--offline',
      '--out',
      path.join(dir, 'out-3'),
    ],
    {
      core,
      cwd: dir,
      print: () => {},
      fetchImpl: async () => {
        throw new Error('offline must not fetch');
      },
    }
  );
  assert.equal(offlineAgain.report.packs.registry, 'not checked');
  const repeat = await runDriftCli(
    [
      '--month',
      '2027-01',
      '--as-of',
      '2027-01-31',
      '--sources',
      sources,
      '--previous',
      path.join(firstOut, 'drift.json'),
      '--offline',
      '--out',
      path.join(dir, 'out-4'),
    ],
    { core, cwd: dir, print: () => {} }
  );
  assert.deepEqual(
    offlineAgain.report.findings.map((item) => item.id),
    repeat.report.findings.map((item) => item.id)
  );
  void fetched;
});

test('drift --offline makes no network calls', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-drift-offline-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(dir, { recursive: true, force: true });
  });
  await writeSources(path.join(dir, 'docs'), '2027-12-01', 'Current policy.');
  const result = await runDriftCli(
    [
      '--month',
      '2027-01',
      '--as-of',
      '2027-01-31',
      '--offline',
      '--out',
      'report',
    ],
    {
      core,
      cwd: dir,
      print: () => {},
      fetchImpl: async () => {
        throw new Error('network');
      },
    }
  );
  assert.equal(result.report.packs.reason, 'offline');
});

test('knolo drift without --out prints usage', () => {
  const result = spawnSync(process.execPath, [cliPath, 'drift'], {
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /knolo drift/);
});

test('overdue claims in one file keep their own owners and review status', async (t) => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-drift-claims-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(cwd, { recursive: true, force: true });
  });
  const dir = path.join(cwd, 'docs');
  await mkdir(dir);
  const file = path.join(dir, 'rules.json');
  const billing = {
    id: 'billing',
    review_by: '2026-11-30',
    owner: 'ops<&team',
    source: 'guide.md',
  };
  const notice = { id: 'notice', review_by: '2026-11-30', source: 'notice.md' };
  const run = async (month, ...args) =>
    (
      await runDriftCli(
        ['--month', month, '--offline', '--out', month, ...args],
        { cwd, core, print: () => {} }
      )
    ).report;

  await writeFile(file, JSON.stringify({ claims: [billing, notice] }));
  const first = await run('2026-12');
  const overdue = first.findings.filter(
    (item) => item.kind === 'claim-expired'
  );
  assert.equal(overdue.length, 2);
  assert.notEqual(overdue[0].id, overdue[1].id);
  assert.equal(
    overdue.find((item) => item.claimId === 'billing').owner,
    billing.owner
  );
  assert.equal(
    Object.hasOwn(
      overdue.find((item) => item.claimId === 'notice'),
      'owner'
    ),
    false
  );
  const html = await readFile(path.join(cwd, '2026-12', 'drift.html'), 'utf8');
  assert.match(html, /rules.json#billing<\/td>\s*<td>ops&lt;&amp;team<\/td>/);
  assert.match(html, /rules.json#notice<\/td>\s*<td>not recorded<\/td>/);

  // Older reports keyed all findings of a given kind by path alone.
  for (const row of first.findings) row.id = row.kind + ':' + row.subject;
  await writeFile(path.join(cwd, 'previous.json'), JSON.stringify(first));
  await writeFile(
    file,
    JSON.stringify({
      claims: [notice, { ...billing, review_by: '2028-02-02' }],
    })
  );
  const next = await run('2027-01', '--previous', 'previous.json');
  const rows = next.findings.filter((item) => item.kind === 'claim-expired');
  assert.equal(rows.length, 2);
  assert.equal(
    rows.find((item) => item.claimId === 'notice').status,
    'still-open'
  );
  assert.equal(
    rows.find((item) => item.claimId === 'billing').status,
    'resolved'
  );

  await writeFile(
    file,
    JSON.stringify({ claims: [billing, { ...billing, owner: 'another team' }] })
  );
  await assert.rejects(
    run('2027-02'),
    /Duplicate freshness subject: rules\.json#billing/u
  );
});
