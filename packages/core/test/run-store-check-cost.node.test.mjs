import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeRunV1 } from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

function withStore(work) {
  const run = createKnowledgeRunV1({
    agentId: 'support',
    imageStateRoot: `sha256-${'a'.repeat(64)}`,
    input: { question: 'refund window' },
    createdAt: 1,
  });
  const directory = mkdtempSync(path.join(tmpdir(), 'knolo-run-store-cost-'));
  const store = DurableKnowledgeRunStoreV5.open(
    path.join(directory, 'run'),
    run
  );
  try {
    work(store);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test('saving a run does not probe every event for each built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const moduleUrl = (file) =>
    JSON.stringify(new URL(file, import.meta.url).href);
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    import { mkdtempSync, rmSync } from 'node:fs';
    import { tmpdir } from 'node:os';
    import path from 'node:path';

    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { createKnowledgeRunV1 } = await import(${moduleUrl('../dist/index.js')});
    const { DurableKnowledgeRunStoreV5 } = await import(${moduleUrl('../dist/node.js')});
    ${withStore}
    withStore((store) => {
      probes = 0;
      store.start(2);
      for (let step = 0; step < 5; step += 1) {
        store.checkpoint({ step, messages: [{ role: 'user', text: 'hi' }] }, 3);
        store.resume(3);
      }
      const { events, checkpoint } = store.snapshot();
      const { state } = checkpoint;
      console.log(JSON.stringify({ events: events.length, state, probes }));
    });
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    events: 11,
    state: { step: 4, messages: [{ role: 'user', text: 'hi' }] },
    probes: 0,
  });
});

test('the run store rejects an event that hides a built-in object', () => {
  withStore((store) => {
    const next = store.start(2);
    for (const builtIn of [
      new Map(),
      new Date(0),
      new Uint8Array(1),
      Promise.resolve(),
      Object(Symbol('a')),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
    ]) {
      const name = builtIn.constructor.name;
      const event = Object.assign(builtIn, next.events[0]);
      Object.setPrototypeOf(event, Object.prototype);
      assert.throws(
        () => store.update({ ...next, events: [event] }),
        /Malformed V5/,
        name
      );
    }
    assert.equal(store.snapshot().runRoot, next.runRoot);
  });
});
