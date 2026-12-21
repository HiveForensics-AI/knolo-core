// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '../../packages/mcp/dist/index.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cards = [
  [
    'flag',
    'drapeau',
    '🇫🇷',
    'A flag can break into regional indicators. Keep both or drop both.',
    'Un drapeau peut se scinder en indicateurs régionaux. Garder la paire entière ou la retirer.',
  ],
  [
    'combining',
    'accent',
    'e\u0301',
    'A combining mark can disappear at a cutoff. Test decomposed text before normalizing it.',
    'Un accent peut disparaître à la coupure. Tester la forme décomposée avant normalisation.',
  ],
  [
    'joiner',
    'jointure',
    '👩\u200d💻',
    'A zero width joiner can connect emoji. Splitting by code point can change the displayed job.',
    'Une jointure invisible peut relier des emoji. Une coupure par point de code peut modifier le métier affiché.',
  ],
];

test('retrieve bilingual Unicode diagnostics and replay a French query', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'unicode triage '));
  t.after(() => rm(home, { recursive: true, force: true }));
  const run = (bin, ...args) =>
    execFileSync(process.execPath, [bin, ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home },
    }).trim();
  const config = join(home, 'box.json');
  const box = (cmd, ...args) =>
    run('packages/box/bin/knolo-box.mjs', cmd, '--config', config, ...args);
  const receipt = (...args) =>
    run('packages/cli/bin/knolo.mjs', 'receipt', ...args);
  const skills = join(home, 'skills');
  const managed = join(home, 'managed');
  await mkdir(managed);
  const segmenter = new Intl.Segmenter('fr', { granularity: 'grapheme' });
  for (const [id, , sample, en, fr] of cards) {
    assert.equal([...segmenter.segment(sample)].length, 1);
    const dir = join(skills, id);
    await mkdir(dir, { recursive: true });
    const points = Array.from(
      sample,
      (c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')
    );
    const text = [
      en,
      fr,
      sample + ' (' + points.join(' ') + ')',
      'UTF-16 units: ' + sample.length,
      'UTF-8 bytes: ' + Buffer.byteLength(sample),
      '',
    ].join('\n');
    await writeFile(join(dir, 'SKILL.md'), text);
  }
  box(
    'init',
    '--skills',
    skills,
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  box('build');
  const out = join(home, 'export');
  await mkdir(out);
  box('export', '--out', out, '--license', 'Apache-2.0');
  const image = join(out, 'skills.v5');
  const dir = join(home, '.knolo', 'box');
  const { sha256, stateRoot } = JSON.parse(
    await readFile(join(dir, 'pins.json'), 'utf8')
  ).scopes.skills;
  assert.equal(
    sha256,
    '0e81ac16837ca48dfc6ff03c993ae31b2523d935f7d48a1bff101f1891d936d1'
  );
  assert.equal(
    stateRoot,
    'sha256-d6d12e01b55f3047a1098f692d57700e30511435d6707918c67ff8b9f0fac050'
  );
  const auditDir = join(home, 'audit');
  const policyPath = join(dir, 'policy.json');
  const { server } = await createKnoloMcp({
    agentId: 'reader',
    auditDir,
    mounts: [
      {
        id: 'unicode',
        path: image,
        sha256,
        stateRoot,
        policyPath,
        agents: ['reader'],
        principal: 'box:reader',
      },
    ],
  });
  const client = new Client({ name: 'unicode-triage', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  let receiptId;
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    for (const [en, fr, sample] of cards) {
      for (const query of [en, fr]) {
        const result = await client.callTool({
          name: 'knolo_search',
          arguments: { query },
        });
        assert.notEqual(result.isError, true);
        const { hits, receipts } = result.structuredContent;
        assert.equal(hits.length, 1, query);
        assert.equal(hits[0].stateRoot, stateRoot);
        assert.ok(hits[0].excerpt.includes(sample), query);
        if (query === 'drapeau') receiptId = receipts[0].receiptId;
      }
    }
  } finally {
    await client.close();
    await server.close();
  }
  assert.ok(receiptId);
  const bundle = join(home, 'flag.receipt.json');
  const exported = receipt(
    'export',
    receiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath
  );
  await writeFile(bundle, exported, { flag: 'wx', mode: 0o600 });
  const verified = JSON.parse(receipt('verify', bundle, '--pack', image));
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptId, receiptId);
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.integrity, 'record-and-replay');
  const citation = JSON.parse(receipt('cite', bundle, '--pack', image));
  assert.deepEqual(citation.pack, { byteSha256: sha256, stateRoot });
  console.log(JSON.stringify(verified, null, 2));
  console.log(JSON.stringify(citation, null, 2));

  const destination = process.env.KNOLO_UNICODE_OUT;
  if (destination) {
    await mkdir(destination, { mode: 0o700 });
    for (const [name, source] of [
      ['skills.v5', image],
      ['policy.json', policyPath],
      ['flag.receipt.json', bundle],
    ]) {
      await writeFile(join(destination, name), await readFile(source), {
        flag: 'wx',
        mode: 0o600,
      });
    }
  }
});
