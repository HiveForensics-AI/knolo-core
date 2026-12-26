// Helper mapping @knolo/mcp search output into BAML KnoloEvidenceChunk inputs.
import path from 'node:path';

export function buildBamlEvidencePayload(imageId, searchText) {
  if (typeof imageId !== 'string' || imageId.trim() === '') {
    throw new Error('imageId must be a non-empty string');
  }
  const match = String(searchText ?? '').match(/qr_[a-f0-9]{24}/);
  if (!match) {
    throw new Error('Knolo MCP search output must contain a qr_ receipt id');
  }
  return [
    {
      imageId,
      receiptId: match[0],
      excerpt: String(searchText),
    },
  ];
}

export function resolvePinnedMcpArgs(knoloConfigPath) {
  if (
    typeof knoloConfigPath !== 'string' ||
    !path.posix.isAbsolute(knoloConfigPath)
  ) {
    throw new Error('knoloConfigPath must be an absolute POSIX path');
  }
  return ['-y', '@knolo/mcp@0.2.6', '--config', knoloConfigPath];
}
