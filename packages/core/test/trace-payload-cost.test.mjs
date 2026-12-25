import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('a trace event does not probe every object of its payload for each built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const core = JSON.stringify(
    new URL('../dist/index.js', import.meta.url).href
  );
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { createTrace } = await import(${core});
    const trace = createTrace();
    const rows = Array.from({ length: 50 }, (_, id) => ({ id, tags: { id } }));
    probes = 0;
    trace.push({
      type: 'tool.executed',
      ts: '2026-12-24T00:00:00.000Z',
      agentId: 'support',
      result: { type: 'tool_result', callId: 'c1', tool: 'db', ok: true, output: { rows } },
    });
    const { output } = trace.events[0].result;
    console.log(JSON.stringify({ rows: output.rows.length, last: output.rows[49], probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    rows: 50,
    last: { id: 49, tags: { id: 49 } },
    probes: 0,
  });
});
