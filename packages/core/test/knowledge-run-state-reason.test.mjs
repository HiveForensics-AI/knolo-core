import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  knowledgeRunInputRootV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

const input = { question: 'Which valve?' };
const pending = () =>
  createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: `sha256-${'a'.repeat(64)}`,
    input,
    createdAt: 1,
  });
const errorOf = (action) => {
  try {
    action();
  } catch (error) {
    return error.message;
  }
  return 'no error';
};

test('a run says which value of its input, state or result cannot be stored', () => {
  const run = startKnowledgeRunV1(pending(), 2);
  const cases = [
    [{ score: 0.7 }, 'state.score is 0.7. Numbers must be whole'],
    [{ hits: [{ score: 1 }, { score: 0.5 }] }, 'state.hits[1].score is 0.5.'],
    [{ 'tool 1': { ms: NaN } }, 'state["tool 1"].ms is NaN, not a whole'],
    [{ id: 2 ** 60 }, 'state.id is 1152921504606847000, outside the range'],
    [{ id: 2n ** 64n }, 'state.id is a bigint that needs more than 64 bits.'],
    [{ delta: -0 }, 'state.delta is -0. Use 0.'],
    [{ answer: undefined }, 'state.answer is undefined. Leave the field out'],
    [{ list: [1, , 3] }, 'state.list[1] is a hole in the array. Use null.'],
    [{ at: new Date(0) }, 'state.at is a Date. Store its toISOString().'],
    [{ seen: new Set() }, 'state.seen is a Set. Use an array.'],
    [{ byId: new Map() }, 'state.byId is a Map. Use a plain object.'],
    [{ page: Promise.resolve() }, 'state.page is a Promise. Wait for it'],
    [{ vector: new Float32Array(2) }, 'state.vector is binary data of'],
    [{ client: new (class Client {})() }, 'state.client is an object of a'],
    [{ next: () => {} }, 'state.next is a function. It cannot be stored.'],
    [{ text: '👋'.slice(0, 1) }, 'state.text has a lone surrogate'],
    [['a'], 'state is an array, not a plain object.'],
    [null, 'state is null, not a plain object.'],
  ];
  for (const [state, reason] of cases) {
    const message = errorOf(() => checkpointKnowledgeRunV1(run, state, 3));
    const expected = `Malformed V5 run checkpoint. ${reason}`;
    assert.equal(message.slice(0, expected.length), expected);
  }
  assert.equal(
    errorOf(() => knowledgeRunInputRootV1({ since: undefined })),
    'Malformed V5 run input. input.since is undefined. Leave the field out or use null.'
  );
  assert.equal(
    errorOf(() => completeKnowledgeRunV1(run, { answer: undefined }, 3)),
    'Malformed V5 run completion result. result.answer is undefined. Leave the field out or use null.'
  );
});

test('an agent run that ends on such a value records which one it was', async () => {
  for (const [step, reason] of [
    [
      { kind: 'complete', result: { answer: 'V2', confidence: 0.83 } },
      /^Malformed V5 run completion result\. result\.confidence is 0\.83\./,
    ],
    [
      { kind: 'checkpoint', state: { ['💥'.slice(1)]: { a: undefined } } },
      /^Malformed V5 run checkpoint\. state\["\\udca5"\]\.a is undefined\./,
    ],
  ]) {
    const saved = [];
    const { run, status } = await executeKnowledgeAgentRunV1({
      run: pending(),
      input,
      executeStep: () => step,
      now: () => 5,
      persist: (next) => void saved.push(next),
    });
    assert.equal(status, 'failed');
    assert.match(run.events.at(-1).payload.error, reason);
    verifyKnowledgeRunV1(run);
    assert.equal(saved.at(-1), run);
  }
});

test('the same values are stored as before, and a deep one gets a short path', () => {
  const nest = (levels) => {
    let value = {};
    for (let i = 1; i < levels; i += 1) value = { a: value };
    return value;
  };
  const good = {
    ...nest(32),
    text: 'naïve 👋',
    big: 2n ** 64n - 1n,
    small: -(2n ** 64n),
    bytes: new Uint8Array([1, 2]),
    list: [null, true, -5, Number.MAX_SAFE_INTEGER, Object.create(null)],
  };
  assert.equal(
    knowledgeRunInputRootV1(good),
    'sha256-2b304cbab24a1c53eede49741990e6c4a368f6c4fdf91bd131d67acf8bbdde2a'
  );
  const loop = {};
  loop.a = loop;
  for (const value of [nest(33), loop])
    assert.equal(
      errorOf(() => knowledgeRunInputRootV1(value)),
      `Malformed V5 run input. input${'.a'.repeat(8)}… is more than 32 levels deep, or it contains itself.`
    );
  // null is allowed on level 33, so undefined is not refused for its depth.
  const deep = (leaf) => {
    let value = leaf;
    for (let i = 0; i < 32; i += 1) value = { a: value };
    return value;
  };
  assert.ok(knowledgeRunInputRootV1(deep(null)));
  assert.equal(
    errorOf(() => knowledgeRunInputRootV1(deep(undefined))),
    `Malformed V5 run input. input${'.a'.repeat(8)}… is undefined. Leave the field out or use null.`
  );
  // A key is quoted, and a long one is cut.
  assert.equal(
    errorOf(() => knowledgeRunInputRootV1({ [`\n${'k'.repeat(500)}`]: 1.5 })),
    `Malformed V5 run input. input["\\n${'k'.repeat(39)}"] is 1.5. Numbers must be whole: store it as a string or in smaller units.`
  );
});

test('bytes are stored from the array itself, not from its prototype', () => {
  const run = startKnowledgeRunV1(pending(), 2);
  const save = (bytes) => checkpointKnowledgeRunV1(run, { bytes }, 3);
  const expected = save(new Uint8Array([1, 2]));
  for (const bytes of [
    runInNewContext('new Uint8Array([1, 2])'),
    Object.setPrototypeOf(new Uint8Array([1, 2]), null),
  ]) {
    const saved = save(bytes);
    assert.deepEqual(saved, expected);
    assert.notEqual(saved.checkpoint.state.bytes, bytes);
    verifyKnowledgeRunV1(saved);
  }

  const detached = new Uint8Array([1]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  assert.equal(
    errorOf(() => save(detached)),
    'Malformed V5 run checkpoint. state.bytes is a Uint8Array. Its buffer was transferred away.'
  );
});

test('a value that cannot be read is refused with its path', () => {
  const run = startKnowledgeRunV1(pending(), 2);
  const revoked = (target) => {
    const { proxy, revoke } = Proxy.revocable(target, {});
    revoke();
    return proxy;
  };
  const fail = () => {
    throw new Error('trap');
  };
  const reason = 'cannot be read. A getter or a Proxy in it threw an error.';
  for (const [state, path] of [
    [{ a: { b: revoked({}) } }, 'state.a.b'],
    [{ list: [1, revoked([])] }, 'state.list[1]'],
    [{ a: new Proxy([1], { getOwnPropertyDescriptor: fail }) }, 'state.a'],
    [{ a: new Proxy({}, { ownKeys: fail }) }, 'state.a'],
    [
      { a: Object.defineProperty({}, 'b', { enumerable: true, get: fail }) },
      'state.a',
    ],
  ]) {
    assert.equal(
      errorOf(() => checkpointKnowledgeRunV1(run, state, 3)),
      `Malformed V5 run checkpoint. ${path} ${reason}`
    );
  }
  assert.equal(
    errorOf(() => checkpointKnowledgeRunV1(run, revoked({}), 3)),
    'Malformed V5 run checkpoint. state is an object that cannot be read, not a plain object.'
  );
});
