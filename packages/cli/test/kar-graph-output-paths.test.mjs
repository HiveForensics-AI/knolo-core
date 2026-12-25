import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { runKarAuthoring } from '../bin/kar-graph.mjs';

function setupFixture(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-kar-graph-paths-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const encoder = new TextEncoder();
  const image = createKnowledgeImageV5({
    actor: 'kar-graph-paths-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('enterprise cancellation policy'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const imagePath = path.join(dir, 'knowledge.knolo');
  writeFileSync(imagePath, image.bytes);

  const sourcePath = path.join(dir, 'knowledge.ceg.yaml');
  writeFileSync(
    sourcePath,
    `format: ceg-source-1
concepts:
  customer:
  cancellation:
evidence:
  policy:
    source: policy.md
relations:
  - from: customer
    type: prohibits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: policy
    requirements:
      - cancel-barred
`
  );

  const inputPath = path.join(dir, 'ontology.json');
  writeFileSync(
    inputPath,
    JSON.stringify({
      concepts: [{ name: 'customer' }],
    })
  );
  const mappingPath = path.join(dir, 'mapping.json');
  writeFileSync(
    mappingPath,
    JSON.stringify({
      format: 'ceg-import-map-1',
      concepts: { path: 'concepts', name: 'name' },
    })
  );

  return { dir, imagePath, sourcePath, inputPath, mappingPath };
}

test('kar graph and package commands reject blank, NUL-byte, and non-string output/verify paths', async (t) => {
  const origCwd = process.cwd();
  const { dir, imagePath, sourcePath, inputPath, mappingPath } =
    setupFixture(t);
  const workDir = path.join(dir, 'work');
  mkdirSync(workDir, { recursive: true });
  process.chdir(workDir);

  try {
    const validOut = path.join(dir, 'knowledge.kar.json');
    await runKarAuthoring('graph', ['build'], {
      image: imagePath,
      source: sourcePath,
      out: validOut,
      json: true,
    });
    assert.equal(existsSync(validOut), true);

    for (const badPath of ['   ', '\t\n', 'out\0.kar.json', 123, true, {}]) {
      await assert.rejects(
        () =>
          runKarAuthoring('graph', ['build'], {
            image: imagePath,
            source: sourcePath,
            out: badPath,
          }),
        /KAR_INPUT_PATH_INVALID/
      );

      await assert.rejects(
        () =>
          runKarAuthoring('graph', ['rebuild'], {
            image: imagePath,
            source: sourcePath,
            previous: validOut,
            out: badPath,
          }),
        /KAR_INPUT_PATH_INVALID/
      );

      await assert.rejects(
        () =>
          runKarAuthoring('graph', ['import', 'json'], {
            input: inputPath,
            mapping: mappingPath,
            out: badPath,
          }),
        /KAR_INPUT_PATH_INVALID/
      );

      await assert.rejects(
        () =>
          runKarAuthoring('package', [], {
            image: imagePath,
            graph: validOut,
            out: badPath,
          }),
        /KAR_INPUT_PATH_INVALID/
      );

      await assert.rejects(
        () => runKarAuthoring('package', ['verify', badPath], {}),
        /KAR_INPUT_PATH_INVALID/
      );
    }

    // No whitespace-named files or directories were created in cwd.
    assert.deepEqual(readdirSync(workDir), []);
  } finally {
    process.chdir(origCwd);
  }
});
