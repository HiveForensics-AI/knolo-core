import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { applyChanges } from '../dist/kite/counterfactual.js';

const digest = `sha256-${'ab'.repeat(32)}`;
const ids = ['policy', 'approval', 'exception'];
const world = {
  format: 'knolo-kite-world-1',
  question: 'Can contractor A access production?',
  asOf: null,
  stateRoot: digest,
  semanticRoot: null,
  obligations: ids.map((id) => ({
    id,
    kind: 'evidence',
    met: true,
    hitIds: [`hit-${id}`],
    sources: [`${id}.md`],
  })),
  rules: {
    format: 'knolo-kite-rules-1',
    proposition: 'contractor access',
    support: ['policy'],
    oppose: [],
    require: ['approval'],
    conflicts: [],
    completeness: [],
  },
  completeness: { format: 'knolo-kite-completeness-1', declarations: [] },
  changes: Array.from({ length: 12 }, (_, index) => ({
    id: `change-${index}`,
    kind: 'amend',
    obligationId: ids[index % ids.length],
  })),
  bounds: {
    maxGraphNodes: 5000,
    maxVariants: 2048,
    maxCounterfactualChanges: 2,
    maxRetrievals: 64,
  },
};

test('the variant search checks changes without one error per built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const url = new URL('../dist/kite/index.js', import.meta.url).href;
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { valueOf } = Boolean.prototype;
    let probes = 0;
    Boolean.prototype.valueOf = function () {
      probes += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { deriveKiteWorld } = await import(${JSON.stringify(url)});
    const world = ${JSON.stringify(world)};
    probes = 0;
    const { variantsChecked } = deriveKiteWorld(world);
    console.log(JSON.stringify({ variantsChecked, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  // 1 unchanged world, 12 single changes, and 66 pairs.
  assert.deepEqual(JSON.parse(child.stdout), {
    variantsChecked: 79,
    probes: 0,
  });
});

test('a change whose prototype was replaced is still rejected', () => {
  const base = new Map(ids.map((id) => [id, true]));
  const change = world.changes[0];
  assert.equal(applyChanges(base, [change]).get('policy'), true);
  for (const builtIn of [
    new Map(),
    new Date(0),
    Promise.resolve(),
    /a/,
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const disguised = Object.assign(builtIn, change);
    Object.setPrototypeOf(disguised, Object.prototype);
    assert.throws(
      () => applyChanges(base, [disguised]),
      /changes\[0\] must be a plain object/
    );
  }
});
