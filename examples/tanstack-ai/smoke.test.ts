import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnoloMcp, loadKnoloMcpConfigFile } from '@knolo/mcp';
import { chat, type ModelMessage } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';
import {
  bindKnoloSearch,
  keepReceiptsLocal,
  metadataSchema,
} from './search.ts';

const imageId = 'support-policy';

async function runChat(
  tool: ReturnType<typeof bindKnoloSearch>,
  calls: Record<string, unknown>
) {
  const adapter = fakeText();
  let provider: ModelMessage[] = [];
  let history: ModelMessage[] = [];
  adapter.setResponses([
    {
      toolCalls: Object.entries(calls).map(([id, input]) => ({
        id,
        name: tool.name,
        input,
      })),
    },
    ({ request }) => {
      provider = request.messages;
      return { text: 'Done' };
    },
  ]);

  const ui = new Map<string, { content: string; metadata: unknown }>();
  for await (const event of chat({
    threadId: 'offline-guide',
    adapter,
    tools: [tool],
    middleware: [
      keepReceiptsLocal,
      {
        name: 'observe-history',
        onConfig(_ctx, config) {
          history = config.messages;
        },
      },
    ],
    messages: [
      { role: 'user', content: 'Look up each question in the guide.' },
    ],
  })) {
    if (event.type === 'RUN_ERROR') assert.fail(event.message);
    if (event.type === 'TOOL_CALL_RESULT') {
      assert.ok(typeof event.content === 'string');
      ui.set(event.toolCallId, {
        content: event.content,
        metadata: event.metadata,
      });
    }
  }
  assert.equal(adapter.state.callCount, 2);
  assert.equal(ui.size, Object.keys(calls).length);
  for (const id of Object.keys(calls)) {
    const message = provider.find(
      (m) => m.role === 'tool' && m.toolCallId === id
    );
    assert.ok(message);
    assert.equal(message.content, ui.get(id)?.content);
    const saved = history.find((m) => m.role === 'tool' && m.toolCallId === id);
    assert.deepEqual(
      saved?.metadata?.knolo,
      metadataSchema.safeParse(ui.get(id)?.metadata).data?.knolo
    );
  }
  assert.doesNotMatch(JSON.stringify(provider), /qr_|sha256-|support-policy/);
  return ui;
}

test('TanStack AI keeps replayable Knolo citations per tool call', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'knolo tanstack '));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const prepare = fileURLToPath(
    new URL('../google_adk_python/prepare-fixture.mjs', import.meta.url)
  );
  const file = execFileSync(process.execPath, [prepare, dir], {
    encoding: 'utf8',
  }).trim();
  const host = await createKnoloMcp(await loadKnoloMcpConfigFile(file));
  const { config, service } = host;
  const tool = bindKnoloSearch(host, imageId);

  await t.test(
    'full, partial and empty results have separate receipts',
    async () => {
      const ui = await runChat(tool, {
        annual: { query: 'enterprise refunds' },
        mixed: { query: 'monthly refunds missing' },
        empty: { query: 'turnips' },
      });
      const ids = new Set<string>();
      for (const [id, match, count] of [
        ['annual', 'all', 1],
        ['mixed', 'partial', 2],
        ['empty', 'none', 0],
      ] as const) {
        const result = ui.get(id);
        assert.ok(result);
        const { knolo } = metadataSchema.parse(result.metadata);
        assert.equal(knolo.imageId, imageId);
        assert.equal(knolo.sources.length, count);
        ids.add(knolo.receiptId);
        await service.verifyReceipt(knolo.receiptId);
        const { passages, match: actual } = JSON.parse(result.content);
        assert.equal(actual, match);
        assert.equal(passages.length, count);
        for (const { ref, objectId, start, end } of knolo.sources) {
          const { stateRoot, imageId } = knolo;
          const chunk = await service.get(
            { imageId, objectId, stateRoot, start, end },
            { agentId: config.agentId }
          );
          assert.deepEqual(passages[ref - 1], { ref, text: chunk.content });
        }
        if (id === 'annual') assert.match(passages[0].text, /30 days/);
      }
      assert.equal(ids.size, 3);
    }
  );

  await t.test('identity and mount are not tool arguments', async () => {
    const before = (await readdir(config.auditDir)).sort();
    const ui = await runChat(tool, {
      extra: { query: 'monthly', agentId: 'other', imageId: 'other' },
    });
    const result = ui.get('extra');
    assert.ok(result);
    assert.match(JSON.parse(result.content).error, /validation/i);
    assert.equal(metadataSchema.safeParse(result.metadata).success, false);
    assert.deepEqual((await readdir(config.auditDir)).sort(), before);
  });

  await t.test('a failed replay releases no text or citation', async () => {
    const failing = bindKnoloSearch(
      {
        config,
        service: {
          search: service.search.bind(service),
          async verifyReceipt() {
            throw new Error('local-only detail');
          },
        },
      },
      imageId
    );
    const ui = await runChat(failing, { failed: { query: 'enterprise' } });
    const result = ui.get('failed');
    assert.ok(result);
    assert.match(JSON.parse(result.content).error, /could not return/);
    assert.doesNotMatch(
      JSON.stringify(result),
      /30 days|local-only detail|qr_/
    );
    assert.equal(metadataSchema.safeParse(result.metadata).success, false);
  });
});
