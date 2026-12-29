import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
} from '@earendil-works/pi-coding-agent';

const dir = await mkdtemp(join(tmpdir(), 'knolo-pi-'));
const file = join(dir, 'config.json');
const previous = process.env.KNOLO_PI_CONFIG;
const save = (path, data) => writeFile(path, JSON.stringify(data));
const principal = 'pi:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};
const image = createKnowledgeImageV5({
  actor: 'pi-example',
  policy,
  objects: ['Ferry passes are blue.', 'Tram passes are orange.'].map(
    (line, index) => ({
      kind: 'chunk',
      meta: { path: 'passes/' + index + '.txt' },
      bytes: new TextEncoder().encode(line),
    })
  ),
});
const mount = {
  id: 'transit',
  path: join(dir, 'transit.v5'),
  sha256: createHash('sha256').update(image.bytes).digest('hex'),
  stateRoot: image.stateRoot,
  policyPath: join(dir, 'policy.json'),
  agents: ['pi'],
  principal,
};
const config = { mounts: [mount], auditDir: join(dir, 'audit') };

async function smoke() {
  process.env.KNOLO_PI_CONFIG = file;
  const loader = new DefaultResourceLoader({
    cwd: dir,
    agentDir: join(dir, 'agent'),
    settingsManager: SettingsManager.inMemory(),
    noExtensions: true,
    noContextFiles: true,
    noThemes: true,
    noSkills: true,
    noPromptTemplates: true,
    additionalExtensionPaths: [
      fileURLToPath(new URL('./index.mjs', import.meta.url)),
    ],
  });
  await loader.reload();
  const { extensions, errors } = loader.getExtensions();
  assert.deepEqual(errors, []);
  const extension = extensions.find((e) => e.tools.has('knolo_search'));
  const tool = extension.tools.get('knolo_search').definition;
  const command = extension.commands.get('knolo-replay');
  const sessionManager = SessionManager.inMemory(dir);
  const notices = [];
  const ui = { notify: (message, level) => notices.push({ message, level }) };
  async function replay(level, id) {
    await command.handler('', { sessionManager, ui });
    const response = notices.pop();
    assert.equal(response.level, level);
    if (id) assert.ok(response.message.includes(id));
  }
  async function run(query, expected) {
    const reply = await tool.execute(
      query,
      { query },
      new AbortController().signal
    );
    const result = JSON.parse(reply.content[0].text);
    assert.equal(result.hits.length, 1);
    assert.match(result.hits[0].excerpt, expected);
    assert.equal(result.hits[0].receiptId, reply.details.receiptId);
    assert.equal(result.hits[0].stateRoot, mount.stateRoot);
    const path = join(config.auditDir, reply.details.receiptId + '.json');
    const raw = await readFile(path);
    assert.equal(JSON.parse(raw).caller.agentId, 'pi');
    assert.equal(
      createHash('sha256').update(raw).digest('hex'),
      reply.details.sha256
    );
    const entry = sessionManager.appendMessage({
      role: 'toolResult',
      toolCallId: query,
      toolName: tool.name,
      ...reply,
      isError: false,
      timestamp: Date.now(),
    });
    return { entry, path, raw, id: reply.details.receiptId };
  }

  await replay('warning');
  const ferry = await run('ferry', /blue/);
  const tram = await run('tram', /orange/);
  await replay('info', tram.id);
  sessionManager.branch(ferry.entry);
  await replay('info', ferry.id);
  await writeFile(ferry.path, tram.raw);
  await replay('error');
  // A valid receipt with different file bytes still differs from the session copy.
  await writeFile(ferry.path, Buffer.concat([ferry.raw, Buffer.from('\n')]));
  await replay('error');
  await writeFile(ferry.path, ferry.raw);
  await replay('info', ferry.id);
  sessionManager.appendMessage({
    role: 'toolResult',
    toolCallId: 'failed',
    toolName: tool.name,
    isError: true,
    content: [{ type: 'text', text: 'Search failed' }],
    timestamp: Date.now(),
  });
  await replay('warning');
  sessionManager.branch(ferry.entry);

  const query = { query: 'ferry' };
  const empty = await tool.execute('x', { query: 'airship' });
  assert.deepEqual(JSON.parse(empty.content[0].text).hits, []);
  assert.match(empty.details.receiptId, /^qr_/);
  await assert.rejects(
    tool.execute('x', { ...query, agentId: 'other' }),
    /only a search query/
  );
  await assert.rejects(tool.execute('x', query, AbortSignal.abort()), {
    name: 'AbortError',
  });
  for (const change of [
    { sha256: '0'.repeat(64) },
    { stateRoot: 'sha256-' + '0'.repeat(64) },
    { agents: ['other'] },
    { principal: 'other' },
    { policyPath: 'relative.json' },
  ]) {
    await save(file, { ...config, mounts: [{ ...mount, ...change }] });
    await assert.rejects(
      tool.execute('x', query),
      /^Error: Knolo search failed\./
    );
  }
  await save(file, { ...config, mounts: [{ ...mount, agents: ['other'] }] });
  await replay('error');
  await save(file, { ...config, auditDir: join(mount.path, 'blocked') });
  await assert.rejects(
    tool.execute('x', query),
    /^Error: Knolo search failed\./
  );
  console.log(
    'Pi loaded the extension. Branch replay, receipt substitution and refusal checks passed.'
  );
}

try {
  await writeFile(mount.path, image.bytes);
  await save(mount.policyPath, policy);
  await save(file, config);
  if (process.argv[2] === '--demo') console.log(file);
  else await smoke();
} finally {
  if (previous === undefined) delete process.env.KNOLO_PI_CONFIG;
  else process.env.KNOLO_PI_CONFIG = previous;
  if (process.argv[2] !== '--demo')
    await rm(dir, { recursive: true, force: true });
}
