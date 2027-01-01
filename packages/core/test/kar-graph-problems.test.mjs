import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createKarSession,
  validateKarSidecar,
} from '../dist/experimental/kar/index.js';

const example = new URL('../../../examples/kar/', import.meta.url);
const image = readFileSync(new URL('knowledge.knolo', example));
const sidecarText = readFileSync(new URL('knowledge.kar.json', example));
const text = 'a non-empty string';

function sidecar(change) {
  const value = JSON.parse(sidecarText);
  change(value.graph, value);
  return value;
}

function problems(change) {
  const checked = validateKarSidecar(sidecar(change));
  if (checked.ok) return [];
  return checked.errors.map(({ code, path, message }) => {
    assert.equal(code, 'KAR_GRAPH_INVALID');
    const [, reason] = message.match(
      /^The committed evidence graph is not valid\. (.+)$/
    );
    return [path, reason];
  });
}

test('validateKarSidecar names the entry of the graph that is wrong', () => {
  assert.deepEqual(
    problems(() => {}),
    []
  );
  for (const [path, reason, change] of [
    [
      'graph.relations[1].to',
      'names "contrct", which is not in graph.nodes',
      (g) => void (g.relations[1].to = 'contrct'),
    ],
    [
      'graph.bindings[0].nodeId',
      'names "terms", which is not in graph.nodes',
      (g) => void (g.bindings[0].nodeId = 'terms'),
    ],
    [
      'graph.nodes[2].id',
      'repeats "policy"',
      (g) => {
        g.nodes[2].id = 'policy';
        g.relations.pop();
        g.bindings.pop();
      },
    ],
    [
      'graph.relations[0].type',
      'is not a field of a KAR graph',
      (g) => void (g.relations[0].type = 'supports'),
    ],
    [
      'graph.relations[0].relation',
      `is missing. It must be ${text}`,
      (g) => void delete g.relations[0].relation,
    ],
    [
      'graph.bindings[1].requirements',
      'is missing. It must be a list without holes',
      (g) => void delete g.bindings[1].requirements,
    ],
    [
      'graph.bindings[0].requirements[1]',
      'repeats "cancel-allowed"',
      (g) => void g.bindings[0].requirements.push('cancel-allowed'),
    ],
    [
      'graph.bindings[0].validUntil',
      'must be a calendar date as YYYY-MM-DD',
      (g) => void (g.bindings[0].validUntil = '2026-02-30'),
    ],
    [
      'graph.bindings[0].authority',
      'must be a safe integer',
      (g) => void (g.bindings[0].authority = '80'),
    ],
    [
      'graph.knowledgeRoot',
      'must be a sha256 digest',
      (g) => void (g.knowledgeRoot = 'sha256-x'),
    ],
    [
      'graph.provenance.producer',
      `must be ${text}`,
      (g) => void (g.provenance.producer = ''),
    ],
    [
      'graph',
      'is missing. It must be a plain object',
      (_, value) => void delete value.graph,
    ],
  ]) {
    assert.deepEqual(problems(change), [[path, `${path} ${reason}.`]], path);
  }
});

test('every refused change of a valid graph has a named problem', () => {
  const values = [undefined, null, -1, 0.5, -0, '', 'x', true, [], [1], {}];
  let refused = 0;
  function visit(path) {
    const read = (graph) => path.reduce((value, key) => value[key], graph);
    const target = read(JSON.parse(sidecarText).graph);
    if (!target || typeof target !== 'object') return;
    for (const key of [...Object.keys(target), 'extra']) {
      if (key === 'extra' && Array.isArray(target)) continue;
      for (const value of values) {
        const found = validateKarSidecar(
          sidecar((graph) => {
            const parent = read(graph);
            if (value === undefined) delete parent[key];
            else parent[key] = value;
          })
        );
        if (found.ok || found.errors[0].code !== 'KAR_GRAPH_INVALID') continue;
        refused += 1;
        const { path: at, message } = found.errors[0];
        assert.ok(message.includes(at), `${[...path, key]} = ${value}`);
        assert.notEqual(at, 'graph', `${[...path, key]} = ${value}`);
      }
      if (key !== 'extra') visit([...path, key]);
    }
  }
  visit([]);
  assert.ok(refused > 300, String(refused));
});

test('the list is bounded, names are quoted safely, and an unreadable graph is refused', () => {
  const many = problems((g) => {
    g.nodes = Array.from({ length: 5000 }, () => ({ id: 1 }));
  });
  assert.equal(many.length, 20);

  let checks = 0;
  const node = new Proxy(
    { id: 'last' },
    {
      getPrototypeOf() {
        checks += 1;
        return Object.prototype;
      },
    }
  );
  const early = problems((g) => {
    g.version = 2;
    g.nodes.push(node);
  });
  assert.deepEqual(early, [['graph.version', 'graph.version must be 1.']]);
  assert.equal(checks, 0, 'finding the words repeats no built-in checks');

  const key = `a\0${'b'.repeat(5000)}`;
  const strange = sidecar((g) => void (g[key] = 1));
  assert.throws(
    () => createKarSession({ image, graph: strange }),
    (error) =>
      error.code === 'KAR_GRAPH_INVALID' &&
      error.message.length < 250 &&
      error.message.includes('graph["a\\u0000bbb')
  );

  assert.deepEqual(
    problems((g) => void (g.relations[0].to = 'a\x7f\x9b31m\u202eb')),
    [
      [
        'graph.relations[0].to',
        'graph.relations[0].to names "a\\u007f\\u009b31m\\u202eb", which is not in graph.nodes.',
      ],
    ]
  );

  let reads = 0;
  const unreadable = sidecar((g) =>
    Object.defineProperty(g, 'version', {
      enumerable: true,
      get() {
        reads += 1;
        if (reads > 1) throw new Error('no second read');
        return 2;
      },
    })
  );
  assert.deepEqual(validateKarSidecar(unreadable).errors, [
    {
      code: 'KAR_GRAPH_INVALID',
      path: 'graph',
      message: 'The committed evidence graph is not valid.',
    },
  ]);
});

test('a session names the binding whose evidence is not in the image', () => {
  const evidenceId = `sha256-${'0'.repeat(64)}`;
  const graph = sidecar((g) => void (g.bindings[1].evidenceId = evidenceId));
  assert.throws(() => createKarSession({ image, graph }), {
    code: 'KAR_GRAPH_NOT_BOUND',
    message: `The committed evidence graph names evidence that is not in this image. Binding "b-contract" names "${evidenceId}".`,
  });
});
