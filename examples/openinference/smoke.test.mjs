import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '@knolo/tools';
import { ROOT_CONTEXT, SpanStatusCode, trace } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { createRetriever } from './retriever.mjs';

const prepare = fileURLToPath(
  new URL('../google_adk_python/prepare-fixture.mjs', import.meta.url)
);
const caller = { agentId: 'mcp', sessionId: 'private-session' };

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'knolo-tracing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const configPath = execFileSync(process.execPath, [prepare, dir], {
    encoding: 'utf8',
  }).trim();
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.mounts.push({ ...config.mounts[0], id: 'second' });
  const service = await KnoloOpenClawService.create(config);
  const exporter = new InMemorySpanExporter();
  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });
  t.after(() => provider.shutdown());
  const tracer = provider.getTracer('knolo-smoke');
  return { config, service, exporter, tracer };
}

test('replay both mounts with a per-mount hit limit, keeping content out of the child span', async (t) => {
  const { service, tracer, exporter } = await setup(t);
  const parent = tracer.startSpan('agent');
  t.after(() => parent.end());
  const retrieve = createRetriever({ service, caller, tracer });
  const result = await retrieve(
    { query: 'refunds missingterm', limit: 1 },
    trace.setSpan(ROOT_CONTEXT, parent)
  );
  assert.equal(result.hits.length, 2);
  assert.match(result.hits[0].excerpt, /30 days/);
  assert.equal(result.receipts.length, 2);
  const [span] = exporter.getFinishedSpans();
  assert.equal(span.parentSpanContext.spanId, parent.spanContext().spanId);
  assert.equal(span.name, 'knolo.search');
  assert.equal(span.status.code, SpanStatusCode.OK);
  assert.deepEqual(
    { ...span.attributes },
    {
      'openinference.span.kind': 'RETRIEVER',
      'knolo.hit_count': 2,
      'knolo.replayed_receipts': 2,
      'knolo.partial_match': true,
    }
  );
  assert.deepEqual(span.events, []);
});

test('no matches still produce receipts and a successful span', async (t) => {
  const { service, tracer, exporter } = await setup(t);
  const result = await createRetriever({ service, tracer, caller })({
    query: 'absentword',
  });
  assert.deepEqual(result.hits, []);
  const [span] = exporter.getFinishedSpans();
  assert.equal(span.attributes['knolo.hit_count'], 0);
  assert.equal(span.attributes['knolo.replayed_receipts'], 2);
  assert.equal(span.status.code, SpanStatusCode.OK);
});

test('a damaged second receipt stops retrieval even with the no-op tracer', async (t) => {
  const { service, tracer, config, exporter } = await setup(t);
  const damaged = {
    async search(...args) {
      const result = await service.search(...args);
      const path = join(
        config.auditDir,
        result.receipts[1].receiptId + '.json'
      );
      const receipt = JSON.parse(await readFile(path, 'utf8'));
      receipt.queryResult.resultRoot = 'changed';
      await writeFile(path, JSON.stringify(receipt));
      return result;
    },
    verifyReceipt: service.verifyReceipt.bind(service),
  };
  for (const sink of [tracer, trace.getTracer('no-provider')]) {
    const retrieve = createRetriever({
      service: damaged,
      tracer: sink,
      caller,
    });
    await assert.rejects(retrieve({ query: 'refunds' }), {
      code: 'IMAGE_INVALID',
    });
  }
  const spans = exporter.getFinishedSpans();
  assert.equal(spans.length, 1);
  assert.deepEqual(
    { ...spans[0].attributes },
    {
      'openinference.span.kind': 'RETRIEVER',
      'knolo.failure_stage': 'replay',
    }
  );
  assert.deepEqual(spans[0].status, { code: SpanStatusCode.ERROR });
  assert.deepEqual(spans[0].events, []);
});

test('access errors retain the service code without exporting the caller', async (t) => {
  const { service, tracer, exporter } = await setup(t);
  const retrieve = createRetriever({
    service,
    tracer,
    caller: { agentId: 'denied' },
  });
  await assert.rejects(retrieve({ query: 'refunds', imageIds: ['second'] }), {
    code: 'ACCESS_DENIED',
  });
  const [span] = exporter.getFinishedSpans();
  assert.equal(span.attributes['knolo.failure_stage'], 'search');
  assert.deepEqual(span.status, { code: SpanStatusCode.ERROR });
  assert.deepEqual(span.events, []);
});
