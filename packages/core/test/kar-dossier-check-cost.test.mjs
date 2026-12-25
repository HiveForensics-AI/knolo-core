import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { snapshotDossierInput } from '../dist/experimental/kar/dossier.js';

const image = createKnowledgeImageV5({
  actor: 'test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Alpha evidence'),
      meta: { source: 'doc.md' },
    },
  ],
});

function inputWith(node, count = 1) {
  return {
    image: image.bytes,
    graph: {
      graph: { nodes: Array.from({ length: count }, () => ({ ...node })) },
    },
    plan: { version: 1 },
    proposition: 'Is alpha here?',
    manifest: {
      format: 'knolo-kar-dossier-1',
      queryDigest: '',
      image: {
        stateRoot: '',
        knowledgeRoot: '',
        objectRoot: '',
        commitDigest: '',
      },
      semanticRoot: '',
      planRoot: '',
      karRoot: '',
      resultDigest: '',
    },
    certificate: {},
    evaluation: {},
  };
}

test('a dossier copy does not probe every row for each built-in type', (t) => {
  if (typeof process.getBuiltinModule !== 'function') {
    t.skip('process.getBuiltinModule needs Node 20.16 or 22.3');
    return;
  }
  const url = new URL('../dist/experimental/kar/dossier.js', import.meta.url);
  // Core reads the methods it probes with while it loads, so wrap one before the
  // import. That needs a child process: this one keeps its built-ins.
  const script = `
    const { has } = WeakMap.prototype;
    let probes = 0;
    WeakMap.prototype.has = function (key) {
      probes += 1;
      return Reflect.apply(has, this, [key]);
    };
    const { snapshotDossierInput } = await import(${JSON.stringify(url.href)});
    const image = { bytes: new Uint8Array([${image.bytes}]) };
    ${inputWith}
    const input = inputWith({ id: 'alpha' }, 50);
    probes = 0;
    const copy = snapshotDossierInput(input);
    const rows = copy.graph.graph.nodes.length;
    console.log(JSON.stringify({ rows, probes }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { rows: 50, probes: 0 });
});

test('a dossier rejects a row that hides a built-in object', () => {
  const input = inputWith({ id: 'alpha' });
  for (const builtIn of [
    new Map(),
    new Set(),
    new Uint8Array(1),
    Promise.resolve(),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const name = builtIn.constructor.name;
    const row = Object.assign(builtIn, { id: 'alpha' });
    Object.setPrototypeOf(row, Object.prototype);
    input.graph.graph.nodes = [row];
    assert.throws(
      () => snapshotDossierInput(input),
      { code: 'KAR_RESULT_INVALID' },
      name
    );
  }
});
