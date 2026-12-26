// Plandex pre-plan context helper querying a pinned Knolo Knowledge Image via
// @knolo/mcp@0.2.6 stdio so coding plans cite verified local knowledge receipts.
import path from 'node:path';

export function buildPlandexContextCommand(knoloConfigPath) {
  if (
    typeof knoloConfigPath !== 'string' ||
    !path.posix.isAbsolute(knoloConfigPath)
  ) {
    throw new Error(
      'knoloConfigPath must be an absolute POSIX path so @knolo/mcp fails closed'
    );
  }
  return {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', knoloConfigPath],
  };
}

export function formatPlandexNote({ imageId, query, searchText }) {
  const match = String(searchText ?? '').match(/qr_[a-f0-9]{24}/);
  if (!match) {
    throw new Error('Knolo search output must contain a qr_ audit receipt id');
  }
  return `# Knolo Pinned Context (${imageId})\n\n- Query: \`${query}\`\n- Receipt: \`${match[0]}\`\n\n${searchText}\n`;
}
