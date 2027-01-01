import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createKnowledgeImageV5, queryKnowledgeImageV5 } from '@knolo/core';

const here = fileURLToPath(new URL('.', import.meta.url));
const packages = join(here, '../../packages');
const pack = join(here, 'files.v5');
const sample = join(here, 'intake.receipt.json');
const dir = mkdtempSync(join(tmpdir(), 'knolo-triage-'));
const env = { HOME: dir, USERPROFILE: dir };
const config = join(dir, 'knolo-mcp-shared.json');

function run(bin, ...args) {
  return execFileSync(process.execPath, [join(packages, bin), ...args], {
    cwd: dir,
    encoding: 'utf8',
    env,
  });
}

function rebuild() {
  const box = 'box/bin/knolo-box.mjs';
  const cfg = join(dir, 'box.json');
  writeFileSync(
    cfg,
    JSON.stringify({
      output: dir,
      agentId: 'box',
      scopes: {
        files: { roots: [join(here, 'cases')] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [] },
      },
    })
  );
  run(box, 'build', '--config', cfg);
  run(
    box,
    'export',
    '--config',
    cfg,
    '--license',
    'Apache-2.0',
    '--out',
    'export'
  );
  assert.ok(
    readFileSync(join(dir, 'export/files.v5')).equals(readFileSync(pack)),
    'The cases no longer match the pinned pack'
  );
}

function receipt(...args) {
  return JSON.parse(run('cli/bin/knolo.mjs', 'receipt', ...args));
}

function verify(bundle) {
  const proof = receipt('verify', bundle, '--pack', pack);
  assert.equal(proof.ok, true);
  assert.equal(proof.integrity, 'record-and-replay');
  assert.equal(proof.decision, 'allow');
  assert.equal(proof.redactedCaller, true);
  const citation = receipt('cite', bundle, '--pack', pack);
  assert.equal(citation.version, 'knolo-verified-answer-v1');
  assert.deepEqual(citation.pack, {
    byteSha256: proof.byteSha256,
    stateRoot: proof.stateRoot,
  });
  return JSON.parse(readFileSync(bundle, 'utf8')).receipt;
}

async function call(name, args) {
  const response = await client.callTool({ name, arguments: args });
  if (response.isError) throw new Error(JSON.stringify(response.content));
  return response.structuredContent;
}

// A valid receipt for a different queue decision must not pass this check.
function covers(record, hit) {
  const [span] = record.returned;
  return (
    record.imageId === hit.imageId &&
    record.stateRoot === hit.stateRoot &&
    record.queryResult.resultRoot === hit.resultRoot &&
    record.returned.length === 1 &&
    span.objectId === hit.objectId &&
    span.start === hit.start &&
    span.end === hit.end
  );
}

// Compute the desk's choice directly, without parsing EQL or using the
// engine's matches. Scope these rules to the three synthetic cases.
function dispatch(name, objects) {
  const rows = objects.map(([kind, label, meta]) => ({ kind, label, meta }));
  const tasks = rows.filter((row) => row.kind === 'task');
  switch (name) {
    case 'intake':
      return tasks
        .filter(({ meta }) => meta.owner === null && meta.stage === 1)
        .sort((a, b) => a.meta.priority - b.meta.priority)
        .slice(0, 1)
        .map(({ label }) => [label]);
    case 'escalation':
      return tasks
        .filter(({ meta }) => Number.isFinite(meta.minutes))
        .sort((a, b) => b.meta.minutes - a.meta.minutes)
        .slice(0, 2)
        .map(({ label }) => [label]);
    case 'handoff': {
      const rota = rows.filter((row) => row.kind === 'responder');
      return tasks.flatMap((task) =>
        rota
          .filter(
            (r) => r.meta.team.toLowerCase() === task.meta.team.toLowerCase()
          )
          .map((r) => [task.label, r.label])
      );
    }
    default:
      throw new Error(`Unknown case: ${name}`);
  }
}

// The receipt covers the retrieved Markdown. Run the typed query separately.
function replay(name, excerpt) {
  const block = /```json\n([\s\S]+?)\n```/.exec(excerpt);
  assert.ok(block, 'Expected a complete JSON case in the search result');
  const { objects, query, expected: documented } = JSON.parse(block[1]);
  const expected = dispatch(name, objects);
  assert.deepEqual(
    documented,
    expected,
    `Incorrect example answer for ${name}`
  );
  const image = createKnowledgeImageV5({
    actor: 'review',
    objects: objects.map(([kind, label, meta]) => ({
      kind,
      bytes: Buffer.from(label),
      meta,
    })),
  });
  const names = new Map(
    image.objects.map((o) => [o.id, Buffer.from(o.bytes).toString()])
  );
  const result = queryKnowledgeImageV5(image, query);
  const rows = result.hits.map((hit) =>
    [hit.objectId, ...(hit.joinedObjectIds ?? [])].map((id) => names.get(id))
  );
  assert.deepEqual(rows, expected, query);
  return {
    image: Buffer.from(image.bytes).toString('base64'),
    query,
    expected,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
  };
}

const client = new Client({ name: 'triage-replay', version: '1.0.0' });
try {
  rebuild();
  const saved = verify(sample);
  assert.equal(saved.query, 'intake');
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(packages, 'mcp/bin/knolo-mcp.mjs'), '--config', config],
      env,
    })
  );
  const vectors = {};
  for (const name of ['intake', 'escalation', 'handoff']) {
    const { hits } = await call('knolo_search', { query: name, limit: 1 });
    assert.equal(hits.length, 1, name);
    const [hit] = hits;
    assert.ok(hit.excerpt.startsWith(`source: cases/${name}.md\n`), name);
    assert.equal(hit.match, 'all');
    const { imageId, objectId, stateRoot, start, end } = hit;
    const span = { imageId, objectId, stateRoot, start, end };
    const page = await call('knolo_get', span);
    for (const [key, value] of Object.entries(span)) {
      assert.equal(page[key], value, key);
    }
    assert.equal(page.content, hit.excerpt);
    assert.equal(covers(saved, hit), name === 'intake', name);
    vectors[name] = replay(name, page.content);
    if (name === 'intake') {
      const fresh = join(dir, 'fresh.json');
      receipt(
        'export',
        hit.receiptId,
        '--redact',
        '--config',
        config,
        '--out',
        fresh
      );
      const record = verify(fresh);
      assert.equal(record.receiptId, hit.receiptId);
      assert.ok(covers(record, hit));
    }
  }
  if (process.argv.includes('--vectors')) console.log(JSON.stringify(vectors));
  else {
    for (const [name, v] of Object.entries(vectors)) {
      console.log(name, v.expected, v.resultRoot);
    }
  }
} finally {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}
