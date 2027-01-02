import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';
import {
  CopilotClient,
  CopilotRequestHandler,
  RuntimeConnection,
} from '@microsoft/copilot-sdk';
import { knoloTurn } from './turn.mjs';

const passage =
  'Café loans end at noon. Return the display case with its stand.';
const headphones = 'Audio loans end at 16:00. Return both headphones.';
const query = 'display case';
const principal = 'copilot:desk';
const caller = { agentId: 'desk', imageId: 'loans' };

async function fixture(t, allowRead = true) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo copilot-'));
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: (allowRead ? ['query', 'read'] : ['query']).map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [passage, headphones].map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const file = path.join(root, 'loans.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(file, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: caller.imageId,
        path: file,
        policyPath,
        agents: [caller.agentId],
        principal,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
      },
    ],
  });
  const sessionId = randomUUID();
  const turn = knoloTurn(service, { ...caller, sessionId });
  const invocation = {
    sessionId,
    toolCallId: 'lookup_1',
    toolName: turn.search.name,
  };
  return { ...turn, service, root, file, auditDir, invocation, sessionId };
}

// Return a tool call, then echo only a source selector actually seen in the
// tool response. No model, credentials, local server or upstream passthrough.
class ScriptedModel extends CopilotRequestHandler {
  requests = 0;
  async openWebSocket() {
    throw new Error('Unexpected WebSocket request.');
  }
  async sendRequest(request) {
    const body = await request.json();
    this.requests++;
    assert.equal(request.url, 'http://127.0.0.1:1/v1/chat/completions');
    assert.deepEqual(
      body.tools.map((t) => t.function.name),
      ['knolo_search']
    );
    const result = body.messages.find((m) => m.role === 'tool');
    const message = { role: 'assistant' };
    if (!result) {
      message.tool_calls = [
        {
          id: 'lookup_1',
          type: 'function',
          function: {
            name: 'knolo_search',
            arguments: JSON.stringify({ query }),
          },
        },
      ];
    } else {
      const { match, passages } = JSON.parse(result.content);
      assert.equal(match, 'all');
      assert.equal(passages.length, 1);
      assert.equal(passages[0].excerpt, passage);
      message.content = passages[0].source;
    }
    return Response.json({
      id: 'chatcmpl-' + this.requests,
      object: 'chat.completion',
      model: body.model,
      created: 1700000000,
      choices: [
        { index: 0, message, finish_reason: result ? 'stop' : 'tool_calls' },
      ],
    });
  }
}

test('Copilot SDK dispatches a search and the host replays the selected passage', async (t) => {
  const { root, sessionId, search, cite, auditDir } = await fixture(t);
  const model = new ScriptedModel();
  const client = new CopilotClient({
    mode: 'empty',
    runtime: RuntimeConnection.forInProcess({ baseDirectory: root }),
    github: { useLoggedInUser: false },
    models: { requestHandler: model },
    observability: { logLevel: 'none' },
  });
  let session;
  try {
    await client.start();
    session = await client.createSession({
      sessionId,
      workingDirectory: root,
      configDirectory: root,
      enableConfigDiscovery: false,
      github: {
        capi: { enabled: false },
        telemetryEnabled: false,
        fetchManagedSettings: false,
        interactiveUser: false,
      },
      model: 'fixture/fixture-chat',
      inference: {
        providers: [
          {
            name: 'fixture',
            type: 'openai',
            wireApi: 'completions',
            baseUrl: 'http://127.0.0.1:1/v1',
          },
        ],
        models: [
          {
            provider: 'fixture',
            id: 'fixture-chat',
            maxContextWindowTokens: 32000,
            maxOutputTokens: 2048,
          },
        ],
      },
      tools: { definitions: [search], availableTools: [search.name] },
      permissions: {
        onRequest: (request) =>
          request.kind === 'custom-tool' && request.toolName === search.name
            ? { kind: 'approved' }
            : {
                kind: 'denied-no-approval-rule-and-could-not-request-from-user',
              },
      },
    });
    const reply = await session.sendAndWait(
      {
        prompt:
          'When is the display case due? Return only the source selector.',
        maxToolTurns: 2,
      },
      15000
    );
    assert.equal(model.requests, 2);
    const source = await cite(reply.data.content.trim());
    assert.equal(source.content, passage);
    assert.equal(source.end - source.start, Buffer.byteLength(passage));
    const record = path.join(auditDir, source.receiptId + '.json');
    const receipt = JSON.parse(await readFile(record, 'utf8'));
    assert.deepEqual(receipt.caller, {
      agentId: caller.agentId,
      sessionId,
      runId: 'lookup_1',
    });
    assert.equal(receipt.query, query);
    assert.deepEqual(receipt.returned, [
      { objectId: source.objectId, start: source.start, end: source.end },
    ]);
    assert.deepEqual(await readdir(auditDir), [source.receiptId + '.json']);
  } finally {
    try {
      await session?.disconnect();
    } finally {
      await client.stop();
    }
  }
});

test('handles are local to one turn and require an intact audit record', async (t) => {
  const { search, cite, service, auditDir, invocation, sessionId } =
    await fixture(t);
  const result = await search.handler({ query }, invocation);
  const [{ source }] = JSON.parse(result.textResultForLlm).passages;
  await assert.rejects(cite(source + '0'), /No matching source/);
  const next = knoloTurn(service, { ...caller, sessionId });
  await assert.rejects(next.cite(source), /No matching source/);
  const { receiptId } = await cite(source);
  await writeFile(path.join(auditDir, receiptId + '.json'), '{}');
  await assert.rejects(cite(source), { code: 'IMAGE_INVALID' });
});

test('no excerpt or path on invalid input, wrong session, cancellation or failed audit', async (t) => {
  const { search, invocation, auditDir, root } = await fixture(t);
  const check = async (args, extra, code) => {
    const r = await search.handler(args, { ...invocation, ...extra });
    assert.deepEqual(r, {
      resultType: 'failure',
      textResultForLlm: code,
      error: code,
    });
  };
  await check({ query, agentId: 'admin' }, {}, 'QUERY_INVALID');
  await check({ query, imageIds: ['private'] }, {}, 'QUERY_INVALID');
  await check({ query: '  ' }, {}, 'QUERY_INVALID');
  await check({ query }, { sessionId: randomUUID() }, 'ACCESS_DENIED');
  await check({ query }, { signal: AbortSignal.abort() }, 'CANCELLED');
  assert.ok(!(await readdir(root)).includes('audit'));
  await writeFile(auditDir, 'a file instead of a directory');
  await check({ query }, {}, 'AUDIT_UNAVAILABLE');
});

test('the host does not use query permission to bypass the read policy', async (t) => {
  const { search, cite, invocation } = await fixture(t, false);
  const r = await search.handler({ query }, invocation);
  const [{ source }] = JSON.parse(r.textResultForLlm).passages;
  await assert.rejects(cite(source), { code: 'ACCESS_DENIED' });
});

test('partial matches stay partial and misses cannot become citations', async (t) => {
  const { search, cite, invocation } = await fixture(t);
  const run = async (q) =>
    JSON.parse(
      (await search.handler({ query: q }, invocation)).textResultForLlm
    );
  const partial = await run('display giraffe');
  assert.equal((await cite(partial.passages[0].source)).match, 'partial');
  assert.deepEqual(await run('giraffe'), { match: 'none', passages: [] });
  await assert.rejects(cite('NONE'), /No matching source/);
});

test('two hits and a later search keep separate sources, even for the same text', async (t) => {
  const { search, cite, invocation, file } = await fixture(t);
  const both = await search.handler({ query: 'loans' }, invocation);
  const { passages } = JSON.parse(both.textResultForLlm);
  assert.deepEqual(
    passages.map((p) => p.excerpt).sort(),
    [passage, headphones].sort()
  );
  const other = await search.handler(
    { query },
    { ...invocation, toolCallId: 'lookup_2' }
  );
  const [again] = JSON.parse(other.textResultForLlm).passages;
  const first = await cite(passages.find((p) => p.excerpt === passage).source);
  const second = await cite(again.source);
  assert.equal(first.objectId, second.objectId);
  assert.notEqual(first.receiptId, second.receiptId);
  for (const p of passages)
    assert.equal((await cite(p.source)).content, p.excerpt);
  await writeFile(file, 'a replaced image');
  await assert.rejects(cite(again.source), { code: 'IMAGE_INVALID' });
});
