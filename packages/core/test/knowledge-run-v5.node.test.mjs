import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  canonicalCbor,
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  digestDomain,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
} from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

function temporaryRunPath() {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-run-'));
  return { directory, path: join(directory, 'run.v5') };
}

test('Node durable V5 run store atomically persists and resumes checkpoints', () => {
  const { directory, path } = temporaryRunPath();
  try {
    const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('run image'), meta: {} }] });
    const initial = createKnowledgeRunV1({ agentId: 'agent', imageStateRoot: image.stateRoot, input: { task: 'inspect' }, createdAt: 10 });
    const store = DurableKnowledgeRunStoreV5.open(path, initial);
    store.start(11);
    const fork = startKnowledgeRunV1(initial, 12);
    assert.throws(() => store.update(fork), /extend.*journal|prefix/i);
    store.checkpoint({ cursor: 4 }, 12);
    const paused = store.snapshot();
    store.close();

    const reopened = DurableKnowledgeRunStoreV5.open(path);
    assert.equal(reopened.runRoot, paused.runRoot);
    const completed = reopened.resume(13);
    assert.equal(completed.status, 'running');
    reopened.complete({ result: 'ok' }, 14);
    const final = reopened.snapshot();
    assert.equal(final.status, 'completed');
    reopened.close();
    assert.equal(readdirSync(directory).some((entry) => entry.endsWith('.tmp')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 run store rejects corruption and releases its lock', () => {
  const { directory, path } = temporaryRunPath();
  try {
    const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('run image'), meta: {} }] });
    const initial = createKnowledgeRunV1({ agentId: 'agent', imageStateRoot: image.stateRoot, input: { task: 'inspect' }, createdAt: 10 });
    const store = DurableKnowledgeRunStoreV5.open(path, initial);
    store.close();
    const corrupted = new Uint8Array(readFileSync(path));
    corrupted[corrupted.length - 1] ^= 1;
    writeFileSync(path, corrupted);
    assert.throws(() => DurableKnowledgeRunStoreV5.open(path), /CBOR|root|run|Malformed/i);
    assert.equal(readdirSync(directory).includes('run.v5.lock'), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 run store steps exactly as the pure functions do', () => {
  const { directory, path } = temporaryRunPath();
  try {
    const state = {
      bytes: new Uint8Array([1, 2]),
      b: [5n, { z: null, a: true }],
      aa: 2n ** 60n,
    };
    let expected = createKnowledgeRunV1({
      agentId: 'agent',
      imageStateRoot: digestDomain('test', canonicalCbor(1)),
      input: { task: 'inspect' },
      createdAt: 10,
    });
    const store = DurableKnowledgeRunStoreV5.open(path, expected);
    const step = (returned, next) => {
      expected = deserializeKnowledgeRunV1(serializeKnowledgeRunV1(next));
      assert.deepEqual(returned, expected);
      assert.deepEqual(Object.keys(returned), Object.keys(expected));
      assert.deepEqual(
        new Uint8Array(readFileSync(path)),
        serializeKnowledgeRunV1(expected)
      );
      // A returned run is not part of the store.
      returned.status = 'failed';
      returned.events[0].at = 99;
      if (returned.checkpoint) returned.checkpoint.state.bytes.fill(9);
      assert.deepEqual(store.snapshot(), expected);
    };
    step(store.start(11), startKnowledgeRunV1(expected, 11));
    step(
      store.checkpoint(state, 12),
      checkpointKnowledgeRunV1(expected, state, 12)
    );
    state.bytes.fill(7);
    assert.throws(() => store.resume(11), /time cannot move backwards/);
    assert.throws(() => store.start(13), /paused -> run\.started/);
    step(store.resume(13), resumeKnowledgeRunV1(expected, 13));
    assert.throws(() => store.checkpoint({ n: 1.5 }, 14), /Malformed V5 run/);
    // A state that is valid when it is checked and too deep when it is copied.
    const deep = JSON.parse('['.repeat(30) + ']'.repeat(30));
    const values = [1, deep];
    const changing = {
      get value() {
        return values.shift();
      },
    };
    assert.throws(() => store.checkpoint(changing, 14), /nesting exceeds/);
    step(
      store.complete({ n: 5n }, 14),
      completeKnowledgeRunV1(expected, { n: 5n }, 14)
    );
    store.close();
    const reopened = DurableKnowledgeRunStoreV5.open(path);
    assert.deepEqual(reopened.snapshot(), expected);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 run store verifies the journal once per step, for the copy it returns', () => {
  const { directory, path } = temporaryRunPath();
  // Every verified event hashes its domain name, so count those. Core keeps its
  // encoder from the time it loads, hence the child process with a wrapped one.
  const script = `
    const { encode } = TextEncoder.prototype;
    let hashed = 0;
    TextEncoder.prototype.encode = function (text) {
      if (String(text).startsWith('knolo:run-event:')) hashed += 1;
      return Reflect.apply(encode, this, [text]);
    };
    const count = (work) => {
      hashed = 0;
      work();
      return hashed;
    };
    const { canonicalCbor, createKnowledgeRunV1, digestDomain } =
      await import(${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)});
    const { DurableKnowledgeRunStoreV5 } =
      await import(${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)});
    const path = ${JSON.stringify(path)};
    const store = DurableKnowledgeRunStoreV5.open(
      path,
      createKnowledgeRunV1({
        agentId: 'agent',
        imageStateRoot: digestDomain('test', canonicalCbor(1)),
        input: { task: 'inspect' },
        createdAt: 0,
      })
    );
    store.start(1);
    for (let at = 2; at < 42; at += 2) {
      store.checkpoint({ cursor: at }, at);
      store.resume(at + 1);
    }
    const step = count(() => store.checkpoint({ cursor: 42 }, 42));
    store.close();
    const reopen = count(() => DurableKnowledgeRunStoreV5.open(path).close());
    console.log(JSON.stringify({ step, reopen }));
  `;
  try {
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { encoding: 'utf8' }
    );
    assert.equal(child.status, 0, child.stderr);
    const { step, reopen } = JSON.parse(child.stdout);
    // Opening a file verifies all 42 events.
    assert.ok(reopen >= 42, `opening the store hashed ${reopen} events`);
    // A step makes one event and checks it, and the copy it returns is verified in
    // full. It used to verify all of them eight times.
    assert.ok(step >= 42, `the returned copy hashed ${step} events`);
    assert.ok(step <= 42 + 4, `one step hashed ${step} events`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
