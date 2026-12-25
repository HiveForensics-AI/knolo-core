import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  applyMemoryLog,
  createCortex,
  memoryToClaimOps,
  normalizeMemoryInput,
  recall,
  remember,
} from '../dist/index.js';

test('memory records are checked without one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const url = new URL('../dist/index.js', import.meta.url).href;
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const core = await import(${JSON.stringify(url)});
    const counts = {};
    const count = (name, ...args) => {
      probes = 0;
      const result = core[name](...args);
      counts[name] = probes;
      return result;
    };
    const cortex = core.createCortex({ actor: 'agent', now: () => 1 });
    const input = { kind: 'note', text: 'a note', labels: ['topic.a'] };
    const log = { version: 1, ops: [count('remember', cortex, input).op] };
    const memories = count('applyMemoryLog', log);
    count('deserializeMemoryLog', core.serializeMemoryLog(log));
    const hits = count('recall', memories, 'note').length;
    const claims = count('memoryToClaimOps', memories[0]).length;
    console.log(JSON.stringify({ counts, hits, claims }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { counts, hits, claims } = JSON.parse(child.stdout);
  assert.equal(hits, 1);
  assert.ok(claims > 0);
  assert.deepEqual(counts, {
    remember: 0,
    applyMemoryLog: 0,
    deserializeMemoryLog: 0,
    recall: 0,
    memoryToClaimOps: 0,
  });
});

test('memory records reject a built-in whose prototype was replaced', () => {
  const [memory] = applyMemoryLog({
    version: 1,
    ops: [
      remember(createCortex({ actor: 'agent', now: () => 1 }), {
        kind: 'note',
        text: 'a note',
      }).op,
    ],
  });
  for (const builtIn of [
    Promise.resolve(),
    new Map(),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const name = builtIn.constructor.name;
    const record = Object.assign(builtIn, memory);
    Object.setPrototypeOf(record, null);
    assert.throws(
      () => normalizeMemoryInput(record),
      /must be an object/,
      name
    );
    assert.throws(
      () => memoryToClaimOps(record),
      /must be a plain object/,
      name
    );
    assert.deepEqual(recall([record], 'note'), [], name);
  }
});
