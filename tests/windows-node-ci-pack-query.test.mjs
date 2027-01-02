import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { extractSearchPayload } from '../examples/windows-node-ci-pack/query.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(
  repoRoot,
  'examples/windows-node-ci-pack/query.mjs'
);

test('windows-node-ci-pack query fails fast when MCP server exits early instead of hanging 15s', () => {
  const missingConfig = path.join(
    os.tmpdir(),
    `knolo-missing-config-${Date.now()}.json`
  );
  const started = Date.now();
  const res = spawnSync(process.execPath, [scriptPath, 'PATHEXT shim'], {
    cwd: repoRoot,
    env: { ...process.env, KNOLO_MCP_CONFIG: missingConfig },
    encoding: 'utf8',
    timeout: 12000,
  });
  const elapsed = Date.now() - started;
  assert.equal(
    res.error?.code,
    undefined,
    `query.mjs hung instead of failing fast (${elapsed}ms): ${res.error?.message}`
  );
  assert.equal(res.status, 1);
  assert.match(res.stderr, /MCP server exited|exited before responding/i);
  assert.doesNotMatch(res.stderr, /Timed out waiting for initialize/i);
  assert.ok(
    elapsed < 11500,
    `Expected fast exit before 15s RPC timeout, took ${elapsed}ms`
  );

  const blankRes = spawnSync(process.execPath, [scriptPath, 'PATHEXT shim'], {
    cwd: repoRoot,
    env: { ...process.env, KNOLO_MCP_CONFIG: '   ' },
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(blankRes.status, 1);
  assert.match(blankRes.stderr, /KNOLO_MCP_CONFIG/);
});

test('extractSearchPayload rejects empty, malformed, exotic, sparse, inherited, and proxy payloads cleanly', () => {
  assert.throws(
    () => extractSearchPayload(null),
    /Invalid knolo_search response/
  );
  assert.throws(
    () => extractSearchPayload([]),
    /Invalid knolo_search response/
  );

  const exotics = [
    new Error('x'),
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new Date(0), Object.prototype),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new URL('https://example.invalid'), null),
    Object.setPrototypeOf(new EventTarget(), null),
    Object.setPrototypeOf(new Headers([['a', '1']]), null),
    Object.setPrototypeOf(new FormData(), null),
    Object.setPrototypeOf(new Request('https://example.invalid'), null),
    Object.setPrototypeOf(new Response('ok'), null),
    Object.setPrototypeOf(new ReadableStream(), null),
    Object.setPrototypeOf(new Intl.DateTimeFormat('en'), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => extractSearchPayload(exotic),
      /Invalid knolo_search response/
    );
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => extractSearchPayload(revoked.proxy),
    /Invalid knolo_search response/
  );

  let protoCalls = 0;
  const statefulProxy = new Proxy(
    { structuredContent: { hitCount: 1, hits: [] } },
    {
      getPrototypeOf() {
        protoCalls += 1;
        return protoCalls <= 1 ? Object.prototype : Date.prototype;
      },
    }
  );
  assert.deepEqual(extractSearchPayload(statefulProxy), {
    hitCount: 1,
    hits: [],
  });
  assert.throws(
    () => extractSearchPayload(statefulProxy),
    /Invalid knolo_search response/
  );

  assert.throws(
    () => extractSearchPayload({ structuredContent: [1, 2, 3] }),
    /structuredContent must be a plain object/
  );

  const customProtoSearch = Object.create({
    structuredContent: { hitCount: 99, hits: [] },
  });
  assert.throws(
    () => extractSearchPayload(customProtoSearch),
    /Invalid knolo_search response/
  );

  const customProtoErrorSearch = Object.create({ isError: true });
  assert.throws(
    () => extractSearchPayload(customProtoErrorSearch),
    /Invalid knolo_search response/
  );

  const customProtoContentSearch = Object.create({
    content: [{ type: 'text', text: '{"hitCount":99,"hits":[]}' }],
  });
  assert.throws(
    () => extractSearchPayload(customProtoContentSearch),
    /Invalid knolo_search response/
  );

  let localAccessorHit = false;
  const throwingSearchProto = Object.create(null);
  Object.defineProperty(throwingSearchProto, 'structuredContent', {
    get() {
      localAccessorHit = true;
      throw new Error('inherited structuredContent getter invoked');
    },
    set() {
      localAccessorHit = true;
      throw new Error('inherited structuredContent setter invoked');
    },
    enumerable: true,
    configurable: true,
  });
  assert.throws(
    () => extractSearchPayload(Object.create(throwingSearchProto)),
    /Invalid knolo_search response/
  );
  assert.equal(localAccessorHit, false);

  assert.throws(
    () =>
      extractSearchPayload({
        structuredContent: Object.create({ hitCount: 99, hits: [] }),
      }),
    /structuredContent must be a plain object/
  );

  assert.throws(
    () =>
      extractSearchPayload({
        content: [
          Object.create({
            type: 'text',
            text: '{"hitCount":99,"hits":[]}',
          }),
        ],
      }),
    /Empty knolo_search response payload/
  );

  assert.throws(
    () => extractSearchPayload({}),
    /Empty knolo_search response payload/
  );
  assert.throws(
    () => extractSearchPayload(Object.create(null)),
    /Empty knolo_search response payload/
  );

  const hugeSparse = [];
  hugeSparse[10_000_000] = { type: 'text', text: '{"hitCount":1}' };
  const t0 = Date.now();
  assert.throws(() => extractSearchPayload({ content: hugeSparse }), /sparse/i);
  assert.ok(Date.now() - t0 < 500, 'huge sparse content must fail in O(1)');

  assert.throws(
    () => extractSearchPayload({ content: [{ type: 'text', text: '' }] }),
    /Empty knolo_search response payload/
  );
  assert.throws(
    () =>
      extractSearchPayload({ content: [{ type: 'text', text: 'not-json' }] }),
    /Invalid JSON in knolo_search response/
  );
  assert.throws(
    () => extractSearchPayload({ content: [{ type: 'text', text: '[1,2]' }] }),
    /must be a JSON object/
  );
  assert.deepEqual(
    extractSearchPayload({ structuredContent: { hitCount: 1, hits: [] } }),
    { hitCount: 1, hits: [] }
  );
  assert.deepEqual(
    extractSearchPayload({
      content: [{ type: 'text', text: '{"hitCount":2,"hits":[]}' }],
    }),
    { hitCount: 2, hits: [] }
  );
});
