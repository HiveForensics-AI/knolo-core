// No weights, native module, API key or running service needed.
import assert from 'node:assert/strict';
import { renameSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { chatEncoder, prepareInput } from './evidence.mjs';
import { caller, fixture, questions } from './fixture.mjs';
import { task, checkRules } from './dispatch.mjs';

// Each UTF-8 byte is one unit in this test double only. Count the host
// framing too. Production counts the resolved chat template with the GGUF.
const encode = (text) => [...Buffer.from('user\n' + text + '\nassistant\n')];
async function desk(t, options) {
  const parent = resolve(tmpdir());
  const root = await mkdtemp(join(parent, 'knolo-window-'));
  t.after(async () => {
    assert.equal(dirname(root), parent);
    await rm(root, { recursive: true, force: true });
  });
  const service = await fixture(root, options);
  return {
    root,
    service,
    caller,
    imageId: 'desk',
    queries: questions,
    task,
    encode,
    contextSize: 512,
    reserve: 8,
  };
}

test('one verified chunk per question, with an exact fit and a one-unit miss', async (t) => {
  const env = await desk(t);
  const large = await prepareInput({ ...env, contextSize: 4096 });
  assert.deepEqual(
    large.sources.map((s) => s.rank),
    [1, 1]
  );
  assert.equal(large.first, large.tokens.length);
  const small = await prepareInput(env);
  assert.ok(small.first > env.contextSize);
  assert.deepEqual(
    small.sources.map((s) => s.rank),
    [2, 1]
  );
  assert.equal(small.first, large.first);
  const text = Buffer.from(small.tokens).toString();
  assert.match(text, /Violet goes to shelf B/);
  assert.match(text, /晚班交接。/);
  assert.doesNotMatch(text, /change log/);
  for (const s of small.sources) {
    await env.service.verifyReceipt(s.receiptId);
    const read = await env.service.get(s, caller);
    assert.equal(read.start, 0);
    assert.equal(Buffer.byteLength(read.content), s.end);
    assert.ok(text.includes(read.content));
  }
  const exact = small.tokens.length + env.reserve;
  assert.deepEqual(
    (await prepareInput({ ...env, contextSize: exact })).tokens,
    small.tokens
  );
  const short = await prepareInput({ ...env, contextSize: exact - 1 });
  assert.equal(short.abstain, 'window');
  assert.equal(short.smallest, small.tokens.length);
  assert.ok(!('tokens' in short));
});

test('a shared chunk is rendered once but keeps both receipt references', async (t) => {
  const env = await desk(t);
  const result = await prepareInput({
    ...env,
    queries: ['evening routing', 'shelf routing'],
  });
  const [a, b] = result.sources;
  assert.equal(a.objectId, b.objectId);
  assert.equal(a.ref, b.ref);
  assert.notEqual(a.receiptId, b.receiptId);
  assert.equal(
    Buffer.from(result.tokens).toString().split('晚班交接。').length,
    2
  );
});

test('strict mode does not quietly use fallback, OR, or empty results', async (t) => {
  const env = await desk(t);
  for (const query of [
    'Juniper courier phantom',
    'Juniper OR shelf',
    'Xanthous',
  ]) {
    assert.deepEqual(
      await prepareInput({ ...env, queries: [questions[0], query] }),
      { abstain: 'incomplete-match', group: 2 }
    );
  }
});

test('a clipped prefix is unsafe even if it includes all search terms', async (t) => {
  const env = await desk(t, { maxExcerptBytes: 40 });
  assert.deepEqual(await prepareInput(env), {
    abstain: 'no-whole-chunk',
    group: 1,
  });
});

test('a query grant is insufficient without read permission', async (t) => {
  await assert.rejects(prepareInput(await desk(t, { read: false })), {
    code: 'ACCESS_DENIED',
  });
});

test('a missing audit directory blocks the handoff after retrieval', async (t) => {
  const env = await desk(t, { maxAuditRecords: 1 });
  let moved = false;
  // Rotation can leave archived receipts readable. Move only this test's
  // audit directory after the reads but before the final receipt checks.
  env.encode = (text) => {
    if (!moved) {
      renameSync(join(env.root, 'audit'), join(env.root, 'offline'));
      moved = true;
    }
    return encode(text);
  };
  await assert.rejects(prepareInput(env), { code: 'NOT_FOUND' });
  assert.equal(moved, true);
});

test('the local host receives the actual framed tokens, including control tokens', () => {
  const tokenizer = Symbol('tokenizer');
  const adapter = chatEncoder(
    { tokenizer },
    {
      generateContextState({ chatHistory }) {
        assert.deepEqual(chatHistory, [
          { type: 'user', text: 'desk' },
          { type: 'model', response: [] },
        ]);
        return {
          contextText: {
            tokenize(tk) {
              assert.equal(tk, tokenizer);
              return [9001, 5, 9010];
            },
          },
        };
      },
    }
  );
  assert.deepEqual(adapter('desk'), [9001, 5, 9010]);
});

test('changing the routing card changes the selected text and image pin', async (t) => {
  const main = await prepareInput(await desk(t));
  const changed = await prepareInput(await desk(t, { swapped: true }));
  assert.notEqual(main.sources[1].stateRoot, changed.sources[1].stateRoot);
  assert.notEqual(main.sources[1].objectId, changed.sources[1].objectId);
  assert.match(
    Buffer.from(changed.tokens).toString(),
    /Violet goes to shelf A/
  );
});

test('invalid windows and unbounded query lists are rejected', async (t) => {
  const env = await desk(t);
  for (const reserve of [0, -1, 0.5, 512, NaN]) {
    await assert.rejects(prepareInput({ ...env, reserve }), RangeError);
  }
  for (const queries of [[], [...questions, ...questions]]) {
    await assert.rejects(prepareInput({ ...env, queries }), RangeError);
  }
});

test('a changed excerpt or receipt reference cannot become model input', async (t) => {
  for (const field of ['excerpt', 'receiptId']) {
    const env = await desk(t);
    const search = env.service.search.bind(env.service);
    env.service.search = async (...args) => {
      const page = await search(...args);
      const hits = page.hits.map((hit) => ({ ...hit, [field]: 'changed' }));
      return { ...page, hits };
    };
    await assert.rejects(
      prepareInput(env),
      /verified page|differs from the search hit/
    );
  }
});

test('rejects empty chat encodings and budgets the complete wrapper', async (t) => {
  const env = await desk(t);
  await assert.rejects(prepareInput({ ...env, encode: () => [] }), /nonempty/);
  const bare = (text) => [...Buffer.from(text)];
  const result = await prepareInput({ ...env, encode: bare });
  const tooTight = await prepareInput({
    ...env,
    contextSize: result.tokens.length + env.reserve,
  });
  assert.equal(tooTight.abstain, 'window');
});

test('the model must quote both cards, even when the format is valid', async (t) => {
  const { cards } = await prepareInput(await desk(t));
  const shift = 'Before 18:00 use Amber. At or after 18:00 use Violet.';
  const route = 'Amber goes to shelf A. Violet goes to shelf B.';
  const output = shift + ' ' + route;
  const lookup = checkRules(output, cards);
  assert.deepEqual(['17:59', '18:00', '19:00'].map(lookup), ['A', 'B', 'B']);
  assert.throws(() => lookup('24:00'), RangeError);
  for (const wrong of [
    shift,
    output + ' extra',
    output.replace('18:00', '17:00'),
    output.replaceAll('18:00', '19:00'),
    output.replace('shelf B', 'shelf A'),
    output.replace('Amber', 'Violet'),
  ])
    assert.equal(checkRules(wrong, cards), null);
  const changed = await prepareInput(await desk(t, { swapped: true }));
  assert.equal(checkRules(output, changed.cards), null);
});

test('lookup derives a different boundary and shift order from quoted facts', () => {
  const shift = 'Before 06:45 use Violet. At or after 06:45 use Amber.';
  const route = 'Amber goes to shelf A. Violet goes to shelf B.';
  const lookup = checkRules(shift + ' ' + route, [
    'cutoff\n' + shift,
    'routing\n' + route + ' 晚班交接。',
  ]);
  assert.deepEqual(['00:00', '06:44', '06:45', '23:59'].map(lookup), [
    'B',
    'B',
    'A',
    'A',
  ]);
});
