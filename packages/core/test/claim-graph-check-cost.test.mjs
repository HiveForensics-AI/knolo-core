import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { validateClaimGraph } from '../dist/index.js';

test('mounting a claim graph does not throw one error per item and built-in type', (t) => {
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
    const { validateClaimGraph } = await import(${JSON.stringify(url)});
    const nodes = Array.from({ length: 50 }, (_, i) => ({
      id: 'n' + i,
      label: 'part ' + i,
      props: { kind: 'part' },
    }));
    const edges = nodes.slice(1).map((to, i) => ({
      id: 'e' + i,
      from: nodes[i].id,
      p: 'includes',
      to: to.id,
      evidence: [i],
    }));
    probes = 0;
    const graph = validateClaimGraph({ version: 1, nodes, edges });
    console.log(JSON.stringify({
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      probes,
    }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    nodes: 50,
    edges: 49,
    probes: 0,
  });
});

test('validateClaimGraph still rejects a built-in whose prototype was replaced', () => {
  const node = { id: 'a', label: 'a' };
  const edge = { id: 'e', from: 'a', p: 'is', to: 'a' };
  const graphWith = (item, position) => ({
    version: 1,
    nodes: [
      position === 'node' ? item : node,
      ...(position === 'props' ? [{ ...node, props: item }] : []),
    ],
    edges: [position === 'edge' ? item : edge],
  });
  for (const make of [
    () => new Map(),
    () => new Set(),
    () => new WeakMap(),
    () => new WeakSet(),
    () => new Date(0),
    () => Promise.resolve(),
    () => /a/,
    () => new ArrayBuffer(8),
    () => new Uint8Array(2),
    () => new DataView(new ArrayBuffer(8)),
    () => Object(1),
    () => Object(Symbol('a')),
    () => new WeakRef({}),
    () => new FinalizationRegistry(() => {}),
    () => new Error('x'),
  ]) {
    for (const [position, fields] of [
      ['node', node],
      ['edge', edge],
      ['props', {}],
    ]) {
      const item = Object.assign(make(), fields);
      const name = `${item.constructor.name} as ${position}`;
      Object.setPrototypeOf(item, Object.prototype);
      assert.equal(validateClaimGraph(graphWith(item, position)), null, name);
    }
  }
  assert.equal(validateClaimGraph(graphWith()).nodes.length, 1);
});
