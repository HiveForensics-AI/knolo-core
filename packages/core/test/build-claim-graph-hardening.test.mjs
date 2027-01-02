import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildClaimGraph } from '../dist/index.js';

function makeArgumentsObject() {
  return (function () {
    return arguments;
  })();
}

function stripProto(value) {
  Object.setPrototypeOf(value, Object.prototype);
  return value;
}

test('buildClaimGraph snapshots doc fields once to prevent multi-read getter TOCTOU', () => {
  let textReads = 0;
  let idReads = 0;
  let headingReads = 0;
  const doc = {
    get id() {
      idReads += 1;
      return idReads === 1 ? 'doc-alpha' : 'mutated-id';
    },
    get heading() {
      headingReads += 1;
      return headingReads === 1 ? 'Alpha' : 999;
    },
    get text() {
      textReads += 1;
      if (textReads === 1) {
        return 'Alpha is deterministic. See [Spec](spec-url) and [[WikiTopic]].\n# Heading\nHeading is defined clearly.';
      }
      throw new Error('doc.text must not be read more than once');
    },
  };

  const graph = buildClaimGraph([doc]);
  assert.equal(textReads, 1);
  assert.equal(idReads, 1);
  assert.equal(headingReads, 1);
  assert.ok(graph.edges.some((edge) => edge.p === 'ref'));
  assert.ok(graph.edges.some((edge) => edge.p === 'mentions'));
  assert.ok(graph.edges.some((edge) => edge.p === 'defined_as'));
  assert.ok(graph.edges.some((edge) => edge.p === 'is'));
});

test('buildClaimGraph reads a definition below a heading and over a wrapped line', () => {
  const claims = (text) => {
    const graph = buildClaimGraph([{ id: 'd1', text }]);
    const labels = new Map(graph.nodes.map((node) => [node.id, node.label]));
    return graph.edges
      .filter((edge) => edge.p === 'is')
      .map((edge) => `${labels.get(edge.from)} -> ${labels.get(edge.to)}`)
      .sort();
  };
  const refund = 'a refund -> a payment back to the customer';
  for (const eol of ['\n', '\r\n']) {
    for (const lines of [
      ['A refund is a payment back to the customer.'],
      ['# Refunds', '', 'A refund is a payment back to the customer.'],
      ['# Refunds', 'A refund is a payment back to the customer.'],
      ['Refunds', '=======', 'A refund is a payment back to the customer.'],
      ['Read this first:', '', 'A refund is a payment back to the customer.'],
      [
        '| Term |',
        '| --- |',
        '',
        'A refund is a payment back to the customer.',
      ],
      [
        '```sh',
        'npm ci',
        '```',
        '',
        'A refund is a payment back to the customer.',
      ],
      ['A refund is a payment back', 'to the customer.'],
      ['# Refunds', '', 'A refund is a payment', '  back to the', 'customer.'],
    ]) {
      assert.deepEqual(
        claims(lines.join(eol)),
        [refund],
        JSON.stringify(lines)
      );
    }
    // A claim does not go on in another block, and lines of code are not joined.
    for (const lines of [
      ['A refund is a payment', '', 'back to the customer.'],
      ['A refund is a payment', '- back to the customer.'],
      ['A refund is a payment', '# Back to the customer.'],
      ['```', 'A refund is a payment', 'back to the customer.', '```'],
    ]) {
      assert.deepEqual(claims(lines.join(eol)), [], JSON.stringify(lines));
    }
  }
});

test('buildClaimGraph rejects invalid maxEdgesPerDoc instead of dropping edges on NaN', () => {
  const docs = [
    { id: 'd1', text: 'Alpha is deterministic. See [Link](target).' },
  ];
  for (const badMax of [
    NaN,
    Infinity,
    -Infinity,
    0,
    -0,
    -5,
    1.5,
    '5',
    null,
    true,
  ]) {
    assert.throws(
      () => buildClaimGraph(docs, { maxEdgesPerDoc: badMax }),
      RangeError
    );
  }
  const limited = buildClaimGraph(docs, { maxEdgesPerDoc: 1 });
  assert.equal(limited.edges.length, 1);
  const nullProtoOpts = Object.assign(Object.create(null), {
    maxEdgesPerDoc: 1,
  });
  assert.equal(buildClaimGraph(docs, nullProtoOpts).edges.length, 1);
});

test('buildClaimGraph rejects non-plain, exotic, sparse, and mutating inputs without instanceof Error', () => {
  const validDoc = { id: 'd1', text: 'Knolo is verifiable.' };

  for (const badDocs of [null, undefined, 'docs', {}, new Uint8Array([1])]) {
    assert.throws(() => buildClaimGraph(badDocs), TypeError);
  }

  const sparse = new Array(2);
  sparse[1] = validDoc;
  assert.throws(() => buildClaimGraph(sparse), /sparse/i);

  const mutatingDocs = [
    {
      id: 'd1',
      get text() {
        mutatingDocs.push({ id: 'd2', text: 'Extra is injected.' });
        return 'Knolo is verifiable.';
      },
    },
  ];
  assert.throws(() => buildClaimGraph(mutatingDocs), /mutated/i);

  const exoticList = [
    null,
    [],
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('boom'),
    vm.runInNewContext('new Error("cross-realm")'),
    Promise.reject(new Error('ignored')),
    new Uint8Array([1]),
    makeArgumentsObject(),
    stripProto(new Map()),
    stripProto(new Date()),
    stripProto(new Error('stripped')),
    stripProto(vm.runInNewContext('new Error("stripped-cross")')),
    Object.defineProperty(
      { text: 'Knolo is verifiable.' },
      Symbol.toStringTag,
      {
        value: 'Spoofed',
        configurable: true,
      }
    ),
    Object.create({ maxEdgesPerDoc: 1, text: 'inherited' }),
  ];
  // Attach catch handler to rejected promise in test input so Node does not emit unhandledRejection.
  exoticList[8].catch(() => {});

  for (const exotic of exoticList) {
    assert.throws(() => buildClaimGraph([validDoc], exotic), TypeError);
    assert.throws(() => buildClaimGraph([exotic]), TypeError);
  }

  assert.throws(() => buildClaimGraph([{ text: 123 }]), /string text/i);
  assert.throws(() => buildClaimGraph([{ text: 'ok', id: 42 }]), /doc id/i);
  assert.throws(
    () => buildClaimGraph([{ text: 'ok', heading: false }]),
    /doc heading/i
  );
});

test('buildClaimGraph preserves whole surrogate pairs when truncating heading definition sentences', () => {
  const prefix = 'a'.repeat(198);
  const text = `# Topic\n${prefix}🚀 tail text here.`;
  const graph = buildClaimGraph([{ id: 'd1', text }]);
  const defEdge = graph.edges.find((edge) => edge.p === 'defined_as');
  assert.ok(defEdge);
  const targetNode = graph.nodes.find((node) => node.id === defEdge.to);
  assert.ok(targetNode);
  for (let i = 0; i < targetNode.label.length; i++) {
    const code = targetNode.label.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = targetNode.label.charCodeAt(i + 1);
      assert.ok(
        next >= 0xdc00 && next <= 0xdfff,
        'unpaired high surrogate in node label'
      );
      i += 1;
    } else {
      assert.ok(
        code < 0xdc00 || code > 0xdfff,
        'unpaired low surrogate in node label'
      );
    }
  }
});

test('buildClaimGraph ends an is/are subject at the first verb', () => {
  const graph = buildClaimGraph([
    {
      id: 'd1',
      text: 'Paris is a city that is in France. Kafka is fast and Redis is faster.',
    },
  ]);
  const labels = new Map(graph.nodes.map((node) => [node.id, node.label]));
  const isEdges = graph.edges
    .filter((edge) => edge.p === 'is')
    .map((edge) => `${labels.get(edge.from)} -> ${labels.get(edge.to)}`)
    .sort();
  assert.deepEqual(isEdges, [
    'kafka -> fast and redis is faster',
    'paris -> a city that is in france',
  ]);
});
