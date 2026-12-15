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
