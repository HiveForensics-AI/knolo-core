import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildKnoloLangGraph } from './graph.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));
const graph = buildKnoloLangGraph({
  imagePath: path.join(here, 'image.v5'),
  pins,
  topK: 2,
});

const state = await graph.invoke({
  query: 'annual enterprise refunds',
});

console.log(
  JSON.stringify(
    {
      decision: state.decision,
      answer: state.answer,
      receiptId: state.receiptId,
      verified: state.verified,
      pin: state.pin,
      citations: state.citations.map((citation) => citation.id),
    },
    null,
    2
  )
);
