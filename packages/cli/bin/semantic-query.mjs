import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const SEMANTIC_QUERY_HELP = `
To sort the hits of a V4 pack by words and meaning:
  --semantic        Use the sidecar that knolo semantic:index wrote next to the pack
  --sidecar <path>  Use a sidecar in another place
  --endpoint <url>  Ollama server for the question (default: http://localhost:11434)`;

// On its own, the core library weighs the words with 0.75. Here the user asks
// for the meaning too, so both count the same.
const BLEND = { enabled: true, wLex: 0.5, wSem: 0.5 };

/**
 * Prepares `knolo query --semantic`: reads the sidecar that
 * `knolo semantic:index` wrote for the pack, and embeds the question with the
 * same model. Returns the `semantic` option of `query()` in the core library.
 */
export async function prepareSemanticQuery({
  core,
  pack,
  question,
  sidecarPath,
  createProvider,
}) {
  const shown = path.relative(process.cwd(), sidecarPath);
  const reindex = 'Run "knolo semantic:index" for this pack.';
  if (!existsSync(sidecarPath))
    throw new Error(`There is no semantic sidecar at ${shown}. ${reindex}`);

  const sidecar = core.parseSidecar(readFileSync(sidecarPath, 'utf8'));
  if (sidecar.packFingerprint !== core.createPackFingerprint(pack))
    throw new Error(
      `The semantic sidecar ${shown} was made for another build of the pack. ${reindex}`
    );

  const provider = await createProvider(sidecar.modelId);
  const queryEmbedding = await provider.embedQuery(question);
  if (queryEmbedding.length !== sidecar.dimension)
    throw new Error(
      `The model ${sidecar.modelId} now returns ${queryEmbedding.length} dimensions, but ${shown} has ${sidecar.dimension}. ${reindex}`
    );
  return { enabled: true, force: true, sidecar, queryEmbedding, blend: BLEND };
}
