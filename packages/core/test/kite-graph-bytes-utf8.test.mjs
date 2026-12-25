import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { KiteError, createKiteSession } from '../dist/kite/index.js';

const DIGEST = 'sha256-' + 'ab'.repeat(32);
const encoder = new TextEncoder();

const image = createKnowledgeImageV5({
  actor: 'kite-graph-bytes-utf8-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('The security policy forbids unmarked access.\n'),
      meta: { source: 'policy.md' },
    },
  ],
});

function sessionInput(graph) {
  return {
    image: image.bytes,
    graph,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Is approval recorded?',
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
        { id: 'approval', kind: 'evidence', term: 'contractor approval' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'approval recorded',
      support: ['policy'],
      oppose: [],
      require: ['approval'],
      conflicts: [],
      completeness: [],
    },
  };
}

// The graph keeps only semanticRoot. Any other field is free text, so one
// invalid byte there is the only thing that can change.
function graphBytes(noteBytes) {
  const head = encoder.encode('{"note":"');
  const tail = encoder.encode(`","semanticRoot":"${DIGEST}"}`);
  const out = new Uint8Array(head.length + noteBytes.length + tail.length);
  out.set(head, 0);
  out.set(noteBytes, head.length);
  out.set(tail, head.length + noteBytes.length);
  return out;
}

function rejection(graph) {
  try {
    createKiteSession(sessionInput(graph));
  } catch (error) {
    return error;
  }
  return null;
}

test('graph bytes that are not UTF-8 are rejected instead of being repaired', () => {
  const cases = {
    'a stray 0xff byte': [0x63, 0x61, 0x66, 0xff],
    'a truncated three-byte sequence': [0x63, 0xe2, 0x82],
    'an overlong encoding': [0x63, 0xc0, 0xaf],
    'an encoded surrogate': [0x63, 0xed, 0xa0, 0x80],
    'a lone continuation byte': [0x63, 0x80],
  };
  for (const [name, bytes] of Object.entries(cases)) {
    const error = rejection(graphBytes(Uint8Array.from(bytes)));
    assert.ok(error instanceof KiteError, name);
    assert.equal(error.code, 'KITE_GRAPH_INVALID', name);
    assert.equal(error.path, 'graph', name);
    assert.match(error.message, /not valid UTF-8/, name);
    assert.ok(error.cause instanceof TypeError, name);
  }
});

test('graph bytes that are valid UTF-8 are still accepted', () => {
  const notes = {
    ascii: encoder.encode('cafe'),
    'two-byte': encoder.encode('caf\u00e9'),
    'four-byte': encoder.encode('caf\u{1F600}'),
    'a real U+FFFD': Uint8Array.from([0x63, 0xef, 0xbf, 0xbd]),
  };
  for (const [name, bytes] of Object.entries(notes)) {
    const session = createKiteSession(sessionInput(graphBytes(bytes)));
    assert.equal(session.semanticRoot, DIGEST, name);
  }
  const plain = encoder.encode(JSON.stringify({ semanticRoot: DIGEST }));
  assert.equal(createKiteSession(sessionInput(plain)).semanticRoot, DIGEST);
  const withBom = new Uint8Array(plain.length + 3);
  withBom.set([0xef, 0xbb, 0xbf], 0);
  withBom.set(plain, 3);
  assert.equal(createKiteSession(sessionInput(withBom)).semanticRoot, DIGEST);
});

test('a graph given as a string, an object or malformed JSON behaves as before', () => {
  const text = JSON.stringify({ semanticRoot: DIGEST });
  assert.equal(createKiteSession(sessionInput(text)).semanticRoot, DIGEST);
  assert.equal(
    createKiteSession(sessionInput({ semanticRoot: DIGEST })).semanticRoot,
    DIGEST
  );
  assert.equal(createKiteSession(sessionInput(undefined)).semanticRoot, null);
  const broken = rejection(encoder.encode('{"semanticRoot":'));
  assert.ok(broken instanceof KiteError);
  assert.equal(broken.code, 'KITE_GRAPH_INVALID');
  assert.doesNotMatch(broken.message, /not valid UTF-8/);
});

test('malformed JSON that also holds invalid UTF-8 fails at the decoding step', () => {
  const head = encoder.encode('{"semanticRoot":');
  const cases = {
    'truncated JSON with a stray 0xff byte': Uint8Array.from([...head, 0xff]),
    'a byte order mark, then truncated JSON with a 0xff byte': Uint8Array.from([
      0xef,
      0xbb,
      0xbf,
      ...head,
      0xff,
    ]),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    const error = rejection(bytes);
    assert.ok(error instanceof KiteError, name);
    assert.equal(error.code, 'KITE_GRAPH_INVALID', name);
    assert.equal(error.path, 'graph', name);
    assert.match(error.message, /not valid UTF-8/, name);
    assert.ok(error.cause instanceof TypeError, name);
  }
});

test('a graph file with NUL bytes is reported as an invalid graph', () => {
  const cases = {
    'a file filled with zeros': new Uint8Array(64),
    'a file that ends in zeros': encoder.encode(
      `{"semanticRoot":"${DIGEST}"${'\0'.repeat(16)}`
    ),
    'a string with a NUL character': '\0',
  };
  for (const [name, graph] of Object.entries(cases)) {
    const error = rejection(graph);
    assert.ok(error instanceof KiteError, name);
    assert.equal(error.code, 'KITE_GRAPH_INVALID', name);
    assert.equal(error.path, 'graph', name);
    assert.ok(error.cause instanceof SyntaxError, name);
  }
});
