// Slack Bolt slash-command / mention handler formatting pinned Knolo MCP search
// responses together with their qr_ audit receipt ID for workspace auditability.
import path from 'node:path';

export function buildSlackKnoloServerArgs(knoloConfigPath) {
  if (
    typeof knoloConfigPath !== 'string' ||
    !path.posix.isAbsolute(knoloConfigPath)
  ) {
    throw new Error(
      'knoloConfigPath must be an absolute POSIX path so @knolo/mcp fails closed'
    );
  }
  return ['-y', '@knolo/mcp@0.2.6', '--config', knoloConfigPath];
}

export function formatSlackReceiptBlocks({ imageId, query, searchText }) {
  const match = String(searchText ?? '').match(/qr_[a-f0-9]{24}/);
  if (!match) {
    throw new Error(
      'Refusing to post Slack reply without a qr_ audit receipt id'
    );
  }
  const receiptId = match[0];
  const snippet = String(searchText).slice(0, 2400);
  return {
    receiptId,
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Knolo pinned lookup* (\`${imageId}\`) for \`${query}\`\n\`\`\`\n${snippet}\n\`\`\``,
        },
      },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `Receipt: \`${receiptId}\` | A receipt is an integrity check. It does not mean a claim is proven.`,
          },
        ],
      },
    ],
  };
}
