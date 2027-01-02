import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { openKnoloMcp } from '@knolo/mcp';
import { openTeamsSearch } from './reply.mjs';

const prepare = fileURLToPath(
  new URL('../google_adk_python/prepare-fixture.mjs', import.meta.url)
);

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-teams-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return execFileSync(process.execPath, [prepare, dir], {
    encoding: 'utf8',
  }).trim();
}

test('a Teams citation identifies a replayable receipt and source passage', async (t) => {
  const configPath = await fixture(t);
  const reply = await openTeamsSearch(configPath);
  const message = await reply('enterprise refunds');
  assert.equal(message.textFormat, 'plain');
  assert.equal(
    message.text,
    'Annual enterprise refunds are available within 30 days. [1]'
  );
  const [citation] = message.entities[0].citation;
  assert.equal(citation.position, 1);
  assert.equal(citation.appearance.name, 'support-policy');
  const [card] = JSON.parse(citation.appearance.text).body;
  const facts = Object.fromEntries(
    card.facts.map(({ title, value }) => [title, value])
  );
  const { service, config } = await openKnoloMcp(configPath);
  await service.verifyReceipt(facts.Receipt);
  const source = await service.get(
    {
      imageId: citation.appearance.name,
      stateRoot: facts['State root'],
      objectId: facts.Object,
    },
    { agentId: config.agentId }
  );
  assert.equal(source.content, citation.appearance.abstract);
  assert.equal(facts['Source bytes'], `${source.start}–${source.end}`);
});

test('citation numbers match the three previews across multiple mounts', async (t) => {
  const configPath = await fixture(t);
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.mounts.push({ ...config.mounts[0], id: 'other-support' });
  await writeFile(configPath, JSON.stringify(config));
  const reply = await openTeamsSearch(configPath);
  const message = await reply('available within');
  const citations = message.entities[0].citation;
  assert.deepEqual(
    citations.map(({ position }) => position),
    [1, 2, 3]
  );
  assert.deepEqual(
    message.text.split('\n\n'),
    citations.map(
      ({ appearance, position }) => `${appearance.abstract} [${position}]`
    )
  );
});

test('partial matches are marked and misses never manufacture a citation', async (t) => {
  const reply = await openTeamsSearch(await fixture(t));
  assert.match((await reply('enterprise penguins')).text, /^Partial match:/);
  const miss = await reply('penguins');
  assert.equal(miss.text, 'No matching passages.');
  assert.equal(miss.entities, undefined);
});

test('a caller outside the mount allowlist gets no passages', async (t) => {
  const configPath = await fixture(t);
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.agentId = 'other';
  await writeFile(configPath, JSON.stringify(config));
  const reply = await openTeamsSearch(configPath);
  await assert.rejects(reply('enterprise refunds'), { code: 'ACCESS_DENIED' });
});
