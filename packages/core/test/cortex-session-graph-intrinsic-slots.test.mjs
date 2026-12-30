import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CortexError, createCortexSession } from '../dist/cortex/index.js';
import {
  compileCegSource,
  createCegSource,
} from '../dist/experimental/kar/authoring/index.js';
import { createKnowledgeImageV5 } from '../dist/index.js';

function makeGraphFixture() {
  const image = createKnowledgeImageV5({
    actor: 'cortex-session-graph-slots-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Contract permits renewal after notice.'
        ),
        meta: { source: 'doc-a.txt' },
      },
    ],
  });
  const built = createCegSource()
    .concept('beta', { label: 'Beta' })
    .concept('alpha', { label: 'Alpha' })
    .evidence('e1', { source: 'doc-a.txt' })
    .relation('beta', 'supports', 'alpha')
    .bind('alpha', { evidence: 'e1', requirements: ['req-1'] })
    .requirement('req-1')
    .build();
  const compiled = compileCegSource({
    image: image.bytes,
    source: built.source,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = new TextEncoder().encode(JSON.stringify(compiled.sidecar));
  return { image, graphBytes };
}

test('createCortexSession parses cross-realm KAR graph Uint8Array via internal slots and rejects detached/forged graph views', async () => {
  const { image, graphBytes } = makeGraphFixture();

  // Cross-realm Uint8Array graph bytes must be accepted.
  const crossGraph = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(graphBytes),
  });
  assert.equal(crossGraph instanceof Uint8Array, false);
  const session = await createCortexSession({
    image: image.bytes,
    graph: crossGraph,
  });
  assert.ok(session);

  // Detached Uint8Array graph bytes must fail closed with CORTEX_KAR_UNBOUND.
  const ab = graphBytes.buffer.slice(0);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () => createCortexSession({ image: image.bytes, graph: detached }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );

  // Forged Uint8Array prototype must fail closed with CORTEX_KAR_UNBOUND.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  await assert.rejects(
    () => createCortexSession({ image: image.bytes, graph: forged }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_KAR_UNBOUND'
  );
});
