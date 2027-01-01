/**
 * Writes `case.json`: one image whose cited evidence has metadata integers on
 * both sides of the safe range. TypeScript, Rust and Python read the same file.
 *
 *   npm run build --workspace @knolo/core
 *   node conformance/kar/metadata-integers-v1/emit.mjs [--check]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createKnowledgeImageV5 } from '../../../packages/core/dist/index.js';
import {
  cegNodeId,
  compileCegSource,
} from '../../../packages/core/dist/kar/authoring/index.js';

const file = new URL('./case.json', import.meta.url);
const integers = [
  2n ** 53n - 1n,
  2n ** 53n,
  2n ** 53n + 1n,
  2n ** 63n - 1n,
  2n ** 63n,
  2n ** 64n - 1n,
  -(2n ** 53n - 1n),
  -(2n ** 53n),
  -(2n ** 53n + 1n),
  -(2n ** 63n),
];
const isSafe = (value) => Number.isSafeInteger(Number(value));

const image = createKnowledgeImageV5({
  actor: 'kar-metadata-integers',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('The customer may cancel.'),
      meta: { ids: integers, rowId: 2n ** 53n + 1n, source: 'policy.txt' },
    },
  ],
});
const compiled = compileCegSource({
  image: image.bytes,
  source: {
    format: 'ceg-source-1',
    concepts: {
      customer: { label: 'Customer' },
      cancellation: { label: 'Cancellation' },
    },
    evidence: { policy: { objectId: image.objects[0].id } },
    relations: [{ from: 'customer', type: 'permits', to: 'cancellation' }],
    bindings: [
      {
        concept: 'cancellation',
        evidence: 'policy',
        requirements: ['cancel-allowed'],
      },
    ],
    requirements: ['cancel-allowed'],
  },
});
if (!compiled.ok) throw new Error('The CEG source did not compile.');

const text = `${JSON.stringify(
  {
    version: 1,
    imageHex: Buffer.from(image.bytes).toString('hex'),
    sidecar: compiled.sidecar,
    proposition: 'May the customer cancel?',
    plan: {
      version: 1,
      anchor: {
        mode: 'supplied',
        witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'customer' }],
      },
      frontierMap: { permits: 'F_S' },
      depth: 2,
      cardinalityBound: 4,
      coverageMode: 'requirements',
      requirements: {
        F_S: ['cancel-allowed'],
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      },
      floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
      profile: 'minimum-cover',
      asOf: '2026-06-01',
      minAuthority: null,
      bounds: {
        maxAnchorNodes: 4,
        maxClosureNodes: 8,
        maxClosureEdges: 8,
        maxFrontierEvidence: 4,
        maxRequirementsPerFrontier: 4,
        maxEvidenceBindings: 4,
        maxCoverVisits: 100,
      },
      lexical: null,
    },
    // Safe integers stay JSON numbers. Larger ones are decimal strings.
    metadata: {
      kind: 'chunk',
      meta: {
        ids: integers.map((value) =>
          isSafe(value) ? Number(value) : String(value)
        ),
        rowId: '9007199254740993',
        source: 'policy.txt',
      },
    },
  },
  null,
  2
)}\n`;

if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== text) {
    console.error('case.json is stale. Run emit.mjs.');
    process.exit(1);
  }
  console.log('KAR metadata integer case is current.');
} else {
  writeFileSync(file, text);
}
