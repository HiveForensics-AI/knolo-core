import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { FILE_BYTE_CAP } from '../dist/limits.js';
import {
  collectCorpora,
  digestScopeSources,
  selectNewestSessions,
} from '../dist/sources.js';

test('selectNewestSessions rejects negative, -0, non-integer limits and sparse or inherited session entries', () => {
  const valid = [
    { updatedAt: '2026-12-20T01:00:00Z', path: 'a' },
    { updatedAt: '2026-12-20T02:00:00Z', path: 'b' },
  ];

  assert.deepEqual(selectNewestSessions(valid, 0), []);
  assert.deepEqual(
    selectNewestSessions(valid, 1).map((item) => item.path),
    ['b']
  );

  for (const badLimit of [-1, -0, Number.NaN, Infinity, 1.5, '1']) {
    assert.throws(
      () => selectNewestSessions(valid, badLimit),
      /non-negative safe integer/i
    );
  }

  assert.throws(() => selectNewestSessions(null), /array/i);

  const sparse = new Array(2);
  sparse[0] = valid[0];
  assert.throws(() => selectNewestSessions(sparse), /sparse/i);

  const inherited = Object.create(valid[0]);
  assert.throws(() => selectNewestSessions([inherited]), /updatedAt and path/i);
});

test('digestScopeSources rejects invalid scopes, prototype keys, sparse roots, and non-string inputs', async () => {
  for (const badScope of ['__proto__', 'constructor', 'toString', 'other']) {
    await assert.rejects(
      digestScopeSources({ scope: badScope, roots: [], grokHome: '/tmp' }),
      /valid box scope/i
    );
  }

  const sparseRoots = new Array(1);
  await assert.rejects(
    digestScopeSources({
      scope: 'files',
      roots: sparseRoots,
      grokHome: '/tmp',
    }),
    /dense string array/i
  );
  await assert.rejects(
    digestScopeSources({ scope: 'files', roots: [123], grokHome: '/tmp' }),
    /dense string array/i
  );
  await assert.rejects(
    digestScopeSources({ scope: 'files', roots: [], grokHome: null }),
    /grokHome must be a string/i
  );
  await assert.rejects(digestScopeSources(null), /must be an object/i);
});

test('collectCorpora bounds JSON recursion depth, caps summary.json bytes, and accepts UTF-8 BOM summaries', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-sources-hardening-'));
  try {
    const transcriptsRoot = path.join(dir, 'sessions');
    const nestedSession = path.join(transcriptsRoot, 's-deep');
    const hugeSummarySession = path.join(transcriptsRoot, 's-huge-summary');
    mkdirSync(nestedSession, { recursive: true });
    mkdirSync(hugeSummarySession, { recursive: true });

    // Valid UTF-8 BOM summary + deeply nested JSON content (2,500 levels) that would overflow unbounded recursion.
    writeFileSync(
      path.join(nestedSession, 'summary.json'),
      `\uFEFF${JSON.stringify({
        agent_name: 'auditor',
        generated_title: 'Deep Turn Test',
        updated_at: '2026-12-20T05:00:00Z',
      })}`
    );
    const deepJson = `${'['.repeat(2500)}"deep-leaf"${']'.repeat(2500)}`;
    const normalTurn = JSON.stringify({
      type: 'user',
      content: JSON.stringify([{ type: 'text', text: 'Normal visible turn' }]),
    });
    const deepTurn = JSON.stringify({
      type: 'assistant',
      content: deepJson,
    });
    writeFileSync(
      path.join(nestedSession, 'chat_history.jsonl'),
      `${normalTurn}\n${deepTurn}\n`
    );

    // Oversized summary.json exceeding FILE_BYTE_CAP must be skipped safely without OOM or throwing.
    const oversizedSummary = `{"agent_name":"big","session_summary":"${'x'.repeat(FILE_BYTE_CAP + 4096)}"}`;
    writeFileSync(
      path.join(hugeSummarySession, 'summary.json'),
      oversizedSummary
    );

    const corpora = await collectCorpora({
      output: path.join(dir, 'out'),
      grokHome: dir,
      agents: ['box'],
      scopes: {
        files: { roots: [] },
        skills: { roots: [] },
        memory: { roots: [] },
        transcripts: { roots: [transcriptsRoot] },
      },
    });
    const transcripts = corpora.find((c) => c.scope === 'transcripts');
    assert.ok(transcripts);
    assert.ok(
      transcripts.chunks.some((c) => c.text.includes('Normal visible turn'))
    );
    assert.ok(!transcripts.chunks.some((c) => c.text.includes('deep-leaf')));
    assert.ok(!transcripts.chunks.some((c) => c.text.includes('agent: big')));
    assert.ok(
      transcripts.chunks.some((c) => c.text.includes('agent: auditor'))
    );

    // Inherited fields on digestScopeSources input are rejected without mutating Object.prototype.
    const inheritedInput = Object.create({
      scope: 'transcripts',
      roots: [transcriptsRoot],
      grokHome: dir,
    });
    await assert.rejects(
      digestScopeSources(inheritedInput),
      /valid box scope/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function revoked(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

test('source digest and session helpers reject revoked proxies without a raw TypeError', async () => {
  const cleanError = (err) => !/revoked/i.test(err.message);
  await assert.rejects(() => digestScopeSources(revoked({})), cleanError);
  await assert.rejects(
    () => digestScopeSources({ roots: revoked([]) }),
    cleanError
  );
  assert.throws(() => selectNewestSessions(revoked([])), cleanError);
  assert.throws(() => selectNewestSessions([revoked({})]), cleanError);
});
