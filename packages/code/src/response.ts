import type { CodeToolChunk, CodeToolResult } from './tools.js';

export const TOKEN_ESTIMATOR = 'code-image-tokens-v1';
export const MAX_RESPONSE_BYTES = 16 * 1024;

export function estimateTokens(text: string): number {
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 4);
}

export function baseResult(
  tool: string,
  chunks: CodeToolChunk[],
  extra: Partial<CodeToolResult> = {}
): CodeToolResult {
  const tokenEstimate = chunks.reduce(
    (sum, chunk) => sum + estimateTokens(chunk.text),
    0
  );
  return {
    ok: true,
    tool,
    estimator: TOKEN_ESTIMATOR,
    tokenEstimate,
    chunks,
    ...extra,
  };
}

// Both digests have fixed-width ASCII encodings. Budget for the exact wire
// response before building the image, so its receipt covers the stored outline.
export function structureFits(chunk: CodeToolChunk, blockId: number): boolean {
  const digest = 'sha256-' + '0'.repeat(64);
  const result = baseResult('code_image_structure', [chunk], {
    packDigest: digest,
    receipt: {
      version: 'code-image-block-v1',
      packDigest: digest,
      blockId,
      sourceDigest: digest,
      id: chunk.id,
    },
  });
  return (
    Buffer.byteLength(JSON.stringify(result), 'utf8') <= MAX_RESPONSE_BYTES
  );
}
