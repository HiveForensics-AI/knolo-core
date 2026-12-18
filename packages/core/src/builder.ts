/*
 * builder.ts
 *
 * Build `.knolo` packs from input docs. Persists raw source text, headings/docIds/token lengths
 * and stores avgBlockLen in meta for stable query-time normalization.
 */

import { buildIndex } from './indexer.js';
import type { Block } from './indexer.js';
import { tokenize } from './tokenize.js';
import { getTextEncoder } from './utils/utf8.js';
import { encodeScaleF16, quantizeEmbeddingInt8L2Norm } from './semantic.js';
import type { AgentDefinitionV1, AgentRegistry } from './agent.js';
import { validateAgentRegistry } from './agent.js';
import { buildClaimGraph } from './graph/build_claim_graph.js';
import { mountPackFromBuffer } from './pack.runtime.js';
import { serializePackV4 } from './pack.v4.js';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
  type AnalyzerProfile,
} from './analyzer.js';

export type BuildInputDoc = {
  id?: string;
  heading?: string;
  namespace?: string;
  text: string;
};
export type BuildPackOptions = {
  /** Defaults to v4. Use 3 only for legacy runtimes such as older ICP canisters. */
  format?: 3 | 4;
  analyzer?: AnalyzerProfile['id'];
  agents?: AgentRegistry | AgentDefinitionV1[];
  semantic?: {
    enabled: boolean;
    modelId: string;
    embeddings: Float32Array[];
    quantization?: { type: 'int8_l2norm'; perVectorScale?: true };
  };
  graph?: {
    enabled?: boolean;
    maxEdgesPerDoc?: number;
  };
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownOption(record: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(record, key)
    ? record[key]
    : undefined;
}

export async function buildPack(
  docs: BuildInputDoc[],
  opts: BuildPackOptions = {}
): Promise<Uint8Array> {
  if (!isPlainRecord(opts)) {
    throw new Error('buildPack options must be an object.');
  }
  const format = ownOption(opts, 'format');
  if (format !== undefined && format !== 3 && format !== 4) {
    throw new Error(
      `Unsupported pack format: ${String(format)}. Expected 3 or 4.`
    );
  }
  const graphOpt = ownOption(opts, 'graph');
  if (graphOpt !== undefined && !isPlainRecord(graphOpt)) {
    throw new Error('buildPack graph options must be an object.');
  }
  const graphEnabledOpt = graphOpt ? ownOption(graphOpt, 'enabled') : undefined;
  if (graphEnabledOpt !== undefined && typeof graphEnabledOpt !== 'boolean') {
    throw new Error('buildPack graph.enabled must be a boolean.');
  }
  const semanticOpt = ownOption(opts, 'semantic');
  if (semanticOpt !== undefined) {
    if (!isPlainRecord(semanticOpt)) {
      throw new Error('buildPack semantic options must be an object.');
    }
    const enabled = ownOption(semanticOpt, 'enabled');
    if (typeof enabled !== 'boolean') {
      throw new Error('buildPack semantic.enabled must be a boolean.');
    }
  }
  const normalizedDocs = validateDocs(docs);

  // Preserve source text exactly. Tokenization is an indexing concern; the
  // stored block is also the evidence/citation surface returned to callers.
  const blocks: Block[] = normalizedDocs.map((d, i) => ({
    id: i,
    text: d.text,
    heading: d.heading,
  }));

  // Build index
  const { lexicon, postings } = buildIndex(blocks);

  const blockTokenLens = blocks.map((b) => tokenize(b.text).length);
  const totalTokens = blockTokenLens.reduce((sum, len) => sum + len, 0);
  const avgBlockLen = blocks.length ? totalTokens / blocks.length : 1;

  const agents = normalizeAgents(
    ownOption(opts, 'agents') as BuildPackOptions['agents']
  );
  const graphEnabled = (graphEnabledOpt as boolean | undefined) ?? true;
  const maxEdgesPerDoc = graphOpt
    ? (ownOption(graphOpt, 'maxEdgesPerDoc') as number | undefined)
    : undefined;
  const claimGraph = graphEnabled
    ? buildClaimGraph(normalizedDocs, {
        maxEdgesPerDoc,
      })
    : null;

  const analyzer = resolveAnalyzerProfile(
    ownOption(opts, 'analyzer') as BuildPackOptions['analyzer']
  );
  const meta = {
    version: 3,
    analyzer: {
      id: analyzer.id,
      version: analyzer.version,
      digest: analyzerProfileDigest(analyzer),
    },
    stats: {
      docs: normalizedDocs.length,
      blocks: blocks.length,
      terms: lexicon.length,
      avgBlockLen,
    },
    ...(agents ? { agents } : {}),
    ...(claimGraph
      ? {
          claimGraph: {
            version: 1 as const,
            nodes: claimGraph.nodes.length,
            edges: claimGraph.edges.length,
          },
        }
      : {}),
  };

  // Persist blocks as objects to optionally carry heading/docId/token length.
  const blocksPayload = blocks.map((b, i) => ({
    text: b.text,
    heading: b.heading ?? null,
    docId: normalizedDocs[i]?.id ?? null,
    namespace: normalizedDocs[i]?.namespace ?? null,
    len: blockTokenLens[i] ?? 0,
  }));

  // Encode sections
  const enc = getTextEncoder();
  const metaBytes = enc.encode(JSON.stringify(meta));
  const lexBytes = enc.encode(JSON.stringify(lexicon));
  const blocksBytes = enc.encode(JSON.stringify(blocksPayload));

  const semanticConfig = semanticOpt as
    NonNullable<BuildPackOptions['semantic']> | undefined;
  const semanticEnabled = Boolean(
    semanticConfig && ownOption(semanticConfig, 'enabled')
  );
  const semanticSection =
    semanticEnabled && semanticConfig
      ? buildSemanticSection(blocks.length, semanticConfig)
      : undefined;
  const semBytes = semanticSection
    ? enc.encode(JSON.stringify(semanticSection.semJson))
    : undefined;
  const semBlob = semanticSection?.semBlob;
  const graphBytes = claimGraph
    ? enc.encode(JSON.stringify(claimGraph))
    : undefined;

  const totalLength =
    4 +
    metaBytes.length +
    4 +
    lexBytes.length +
    4 +
    postings.length * 4 +
    4 +
    blocksBytes.length +
    (semanticEnabled && semBytes && semBlob
      ? 4 + semBytes.length + 4 + semBlob.length
      : 0) +
    (graphBytes ? 4 + graphBytes.length : 0);

  const out = new Uint8Array(totalLength);
  const dv = new DataView(out.buffer);
  let offset = 0;

  // meta
  dv.setUint32(offset, metaBytes.length, true);
  offset += 4;
  out.set(metaBytes, offset);
  offset += metaBytes.length;

  // lexicon
  dv.setUint32(offset, lexBytes.length, true);
  offset += 4;
  out.set(lexBytes, offset);
  offset += lexBytes.length;

  // postings (alignment-safe via DataView)
  dv.setUint32(offset, postings.length, true);
  offset += 4;
  for (let i = 0; i < postings.length; i++) {
    dv.setUint32(offset, postings[i], true);
    offset += 4;
  }

  // blocks
  dv.setUint32(offset, blocksBytes.length, true);
  offset += 4;
  out.set(blocksBytes, offset);
  offset += blocksBytes.length;

  if (semanticEnabled && semBytes && semBlob) {
    dv.setUint32(offset, semBytes.length, true);
    offset += 4;
    out.set(semBytes, offset);
    offset += semBytes.length;
    dv.setUint32(offset, semBlob.length, true);
    offset += 4;
    out.set(semBlob, offset);
    offset += semBlob.length;
  }

  if (graphBytes) {
    dv.setUint32(offset, graphBytes.length, true);
    offset += 4;
    out.set(graphBytes, offset);
  }

  if (format === 3) return out;
  return serializePackV4(mountPackFromBuffer(out.buffer), normalizedDocs);
}

function normalizeAgents(
  input?: BuildPackOptions['agents']
): AgentRegistry | undefined {
  if (input === undefined) return undefined;
  const registry = Array.isArray(input)
    ? { version: 1 as const, agents: input }
    : input;
  validateAgentRegistry(registry);
  return registry;
}

function buildSemanticSection(
  blockCount: number,
  semantic: NonNullable<BuildPackOptions['semantic']>
): { semJson: object; semBlob: Uint8Array } {
  const modelId = ownOption(semantic, 'modelId');
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new Error('semantic.modelId must be a non-empty string.');
  }
  const embeddings = ownOption(semantic, 'embeddings');
  if (!Array.isArray(embeddings) || embeddings.length !== blockCount) {
    throw new Error(
      `semantic.embeddings must be provided with one embedding per block (expected ${blockCount}).`
    );
  }

  const quantizationType = semantic.quantization?.type ?? 'int8_l2norm';
  if (quantizationType !== 'int8_l2norm') {
    throw new Error(
      `Unsupported semantic quantization type: ${quantizationType}`
    );
  }

  const dims = embeddings[0]?.length ?? 0;
  if (!dims)
    throw new Error(
      'semantic.embeddings must contain vectors with non-zero dimensions.'
    );

  const vecs = new Int8Array(embeddings.length * dims);
  const scales = new Uint16Array(embeddings.length);

  for (let i = 0; i < embeddings.length; i++) {
    const embedding = embeddings[i];
    if (!(embedding instanceof Float32Array)) {
      throw new Error(`semantic.embeddings[${i}] must be a Float32Array.`);
    }
    if (embedding.length !== dims) {
      throw new Error(
        `semantic.embeddings[${i}] dims mismatch: expected ${dims}, got ${embedding.length}.`
      );
    }

    const { q, scale } = quantizeEmbeddingInt8L2Norm(embedding);
    vecs.set(q, i * dims);
    scales[i] = encodeScaleF16(scale);
  }

  const vecByteOffset = 0;
  const vecByteLength = vecs.byteLength;
  const scalesByteOffset = vecByteLength;
  const scalesByteLength = scales.byteLength;

  const semBlob = new Uint8Array(vecByteLength + scalesByteLength);
  semBlob.set(
    new Uint8Array(vecs.buffer, vecs.byteOffset, vecByteLength),
    vecByteOffset
  );
  semBlob.set(
    new Uint8Array(scales.buffer, scales.byteOffset, scalesByteLength),
    scalesByteOffset
  );

  const semJson = {
    version: 1,
    modelId: semantic.modelId,
    dims,
    encoding: 'int8_l2norm',
    perVectorScale: true,
    blocks: {
      vectors: { byteOffset: vecByteOffset, length: vecs.length },
      scales: {
        byteOffset: scalesByteOffset,
        length: scales.length,
        encoding: 'float16',
      },
    },
  };

  return { semJson, semBlob };
}

function validateDocs(docs: BuildInputDoc[]): BuildInputDoc[] {
  if (!Array.isArray(docs)) {
    throw new Error(
      'buildPack expects an array of docs: [{ text, id?, heading?, namespace? }, ...]'
    );
  }

  const validated: BuildInputDoc[] = [];
  for (let i = 0; i < docs.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(docs, i)) {
      throw new Error(
        `Invalid doc at index ${i}: expected an object with a string "text" field.`
      );
    }
    const doc = docs[i];
    if (!isPlainRecord(doc)) {
      throw new Error(
        `Invalid doc at index ${i}: expected an object with a string "text" field.`
      );
    }
    if (typeof doc.text !== 'string' || !doc.text.trim()) {
      throw new Error(
        `Invalid doc at index ${i}: "text" must be a non-empty string.`
      );
    }
    if (doc.id !== undefined && typeof doc.id !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "id" must be a string when provided.`
      );
    }
    if (doc.heading !== undefined && typeof doc.heading !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "heading" must be a string when provided.`
      );
    }
    if (doc.namespace !== undefined && typeof doc.namespace !== 'string') {
      throw new Error(
        `Invalid doc at index ${i}: "namespace" must be a string when provided.`
      );
    }
    validated.push(doc as BuildInputDoc);
  }
  return validated;
}
