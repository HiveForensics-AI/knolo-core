import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { CortexError, createCortexSession } from '../dist/cortex/index.js';
import {
  compileCegSource,
  createCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const encoder = new TextEncoder();

const image = createKnowledgeImageV5({
  actor: 'cortex-graph-bytes-utf8-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: encoder.encode('Enterprise customers may not cancel.'),
      meta: { source: 'contract.md', namespace: 'legal' },
    },
  ],
});

const built = createCegSource()
  .concept('contract', { label: 'Enterprise contract' })
  .concept('cancel', { label: 'Cancellation' })
  .evidence('clause', { source: 'contract.md', namespace: 'legal' })
  .relation('contract', 'prohibits', 'cancel')
  .bind('cancel', { evidence: 'clause', requirements: ['cancel-barred'] })
  .requirement('cancel-barred')
  .build();
const compiled = compileCegSource({ source: built.source, image: image.bytes });
assert.equal(compiled.ok, true);
const graphText = compiled.bytes;

// The provenance note is free text that the KAR session does not read, so a
// byte that is not UTF-8 there is the only thing that can change.
function graphWithNote(noteBytes) {
  const marker = '"provenance":{';
  const at = graphText.indexOf(marker);
  assert.notEqual(at, -1);
  const cut = at + marker.length;
  const head = encoder.encode(graphText.slice(0, cut) + '"note":"');
  const tail = encoder.encode('",' + graphText.slice(cut));
  const out = new Uint8Array(head.length + noteBytes.length + tail.length);
  out.set(head, 0);
  out.set(noteBytes, head.length);
  out.set(tail, head.length + noteBytes.length);
  return out;
}

async function rejection(graph) {
  try {
    await createCortexSession({ image: image.bytes, graph });
  } catch (error) {
    return error;
  }
  return null;
}

test('graph bytes that are not UTF-8 are rejected instead of being repaired', async () => {
  const cases = {
    'a stray 0xff byte': [0x63, 0x61, 0x66, 0xff],
    'a truncated three-byte sequence': [0x63, 0xe2, 0x82],
    'an overlong encoding': [0x63, 0xc0, 0xaf],
    'an encoded surrogate': [0x63, 0xed, 0xa0, 0x80],
    'a lone continuation byte': [0x63, 0x80],
  };
  for (const [name, bytes] of Object.entries(cases)) {
    const error = await rejection(graphWithNote(Uint8Array.from(bytes)));
    assert.ok(error instanceof CortexError, name);
    assert.equal(error.code, 'CORTEX_KAR_UNBOUND', name);
    assert.equal(error.path, 'graph', name);
    assert.match(error.message, /not valid UTF-8/, name);
    assert.ok(error.cause instanceof TypeError, name);
  }
});

test('graph bytes that are valid UTF-8 are still accepted', async () => {
  const notes = {
    ascii: encoder.encode('cafe'),
    'two-byte': encoder.encode('caf\u00e9'),
    'four-byte': encoder.encode('caf\u{1F600}'),
    'a real U+FFFD': Uint8Array.from([0x63, 0xef, 0xbf, 0xbd]),
  };
  for (const [name, bytes] of Object.entries(notes)) {
    const session = await createCortexSession({
      image: image.bytes,
      graph: graphWithNote(bytes),
    });
    assert.ok(session.kar, name);
  }
  const plain = encoder.encode(graphText);
  assert.ok(
    (await createCortexSession({ image: image.bytes, graph: plain })).kar
  );
  const withBom = new Uint8Array(plain.length + 3);
  withBom.set([0xef, 0xbb, 0xbf], 0);
  withBom.set(plain, 3);
  assert.ok(
    (await createCortexSession({ image: image.bytes, graph: withBom })).kar
  );
});

test('a graph given as a string or an object behaves as before', async () => {
  assert.ok(
    (await createCortexSession({ image: image.bytes, graph: graphText })).kar
  );
  assert.ok(
    (
      await createCortexSession({
        image: image.bytes,
        graph: JSON.parse(graphText),
      })
    ).kar
  );
  const broken = await rejection(encoder.encode('{"commitDigest":'));
  assert.ok(broken instanceof CortexError);
  assert.equal(broken.code, 'CORTEX_KAR_UNBOUND');
  assert.doesNotMatch(broken.message, /not valid UTF-8/);
});

test('malformed JSON that also holds invalid UTF-8 fails at the decoding step', async () => {
  const head = encoder.encode('{"commitDigest":"');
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
    const error = await rejection(bytes);
    assert.ok(error instanceof CortexError, name);
    assert.equal(error.code, 'CORTEX_KAR_UNBOUND', name);
    assert.equal(error.path, 'graph', name);
    assert.match(error.message, /not valid UTF-8/, name);
    assert.ok(error.cause instanceof TypeError, name);
  }
});
