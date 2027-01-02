import assert from 'node:assert/strict';
import test from 'node:test';
import { createRebuildRunner } from '../dist/rebuild-runner.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('createRebuildRunner coalesces identical in-flight specs and runs updated specs sequentially', async () => {
  const started = [];
  const gates = [];
  const runner = createRebuildRunner((spec) => {
    started.push(spec.command);
    const gate = deferred();
    gates.push(gate);
    return gate.promise;
  });

  const specA = { command: 'cmd-a', args: ['1'], timeoutMs: 1000 };
  const specB = { command: 'cmd-b', args: ['2'], timeoutMs: 1000 };

  const p1 = runner(specA);
  const p2 = runner({ command: 'cmd-a', args: ['1'], timeoutMs: 1000 });
  const p3 = runner(specB);

  // Only specA should be running initially (strict serialization, no overlapping processes)
  assert.deepEqual(started, ['cmd-a']);

  let p3Settled = false;
  p3.then(() => {
    p3Settled = true;
  });

  gates[0].resolve();
  await Promise.all([p1, p2]);
  await Promise.resolve();

  // specB must now have been launched rather than dropped
  assert.deepEqual(started, ['cmd-a', 'cmd-b']);
  assert.equal(p3Settled, false);

  gates[1].resolve();
  await p3;
  assert.equal(p3Settled, true);
});

test('createRebuildRunner does not poison a queued valid spec when an earlier spec fails', async () => {
  const runner = createRebuildRunner();
  const badSpec = { command: 'bad\0cmd', args: [], timeoutMs: 1000 };
  const goodSpec = {
    command: process.execPath,
    args: ['-e', 'process.exit(0)'],
    timeoutMs: 5000,
  };

  const pBad = runner(badSpec);
  const pGood = runner(goodSpec);

  await assert.rejects(pBad);
  await assert.doesNotReject(pGood);
});

test('createRebuildRunner snapshots spec getters once and isolates malformed, revoked-Proxy, sparse, and mutating-length specs', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.throws(() => createRebuildRunner('not-a-fn'), TypeError);

    const seen = [];
    const runner = createRebuildRunner(async (spec) => {
      seen.push(spec);
    });

    let timeoutReads = 0;
    const singleReadSpec = {
      command: 'echo',
      args: ['ok'],
      get timeoutMs() {
        timeoutReads += 1;
        return timeoutReads === 1 ? 2500 : 99999;
      },
    };
    await runner(singleReadSpec);
    assert.equal(timeoutReads, 1);
    assert.equal(seen[0].timeoutMs, 2500);

    const { proxy: revokedSpec, revoke } = Proxy.revocable({}, {});
    revoke();
    const hugeSparse = new Array(10_000_000);
    let lenReads = 0;
    const mutLenArgs = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });

    const startMs = Date.now();
    await assert.rejects(() => runner(revokedSpec), TypeError);
    for (const inst of [
      new Map(),
      new EventTarget(),
      new Headers(),
      new Intl.Segmenter(),
      Promise.reject(new Error('unhandled-spec-probe')),
    ]) {
      Object.setPrototypeOf(inst, null);
      Object.assign(inst, { command: 'echo', args: [] });
      await assert.rejects(() => runner(inst), TypeError);
    }
    await assert.rejects(
      () => runner({ command: 'x', args: hugeSparse }),
      /sparse/i
    );
    await assert.rejects(
      () => runner({ command: 'x', args: mutLenArgs }),
      /mutated/i
    );
    assert.ok(Date.now() - startMs < 2000);

    // Valid run after invalid specs still succeeds cleanly
    await runner({ command: 'after', args: [] });
    assert.equal(seen.length, 2);
    assert.equal(seen[1].command, 'after');

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
