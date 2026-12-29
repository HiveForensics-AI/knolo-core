// Programmatic TypeScript workflow using @openai/codex-sdk with Knolo
// (@knolo/mcp@0.2.7) configured in ~/.codex/config.toml ([mcp_servers.knolo]).
// Codex owns the model and OPENAI_API_KEY; Knolo serves read-only pinned
// Knowledge Images over stdio and returns qr_ query receipts.
// A receipt is an integrity check. It does not mean a claim is proven.
import path from 'node:path';
import { Codex } from '@openai/codex-sdk';

function readEnvString(
  env: NodeJS.ProcessEnv,
  key: string
): string | undefined {
  try {
    if (env === null || typeof env !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(env, key)) return undefined;
    const value = env[key];
    return typeof value === 'string' && value.trim().length > 0
      ? value.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

export async function runCodexThreadWithKnolo(
  workingDirectory: string,
  prompt: string
): Promise<string> {
  const configPath = readEnvString(process.env, 'KNOLO_MCP_CONFIG');
  if (!configPath || !path.isAbsolute(configPath)) {
    throw new Error(
      'Set KNOLO_MCP_CONFIG to the absolute knolo-mcp.json path configured in ~/.codex/config.toml.'
    );
  }

  const codex = new Codex();
  const thread = codex.startThread({
    workingDirectory,
  });

  const turn = await thread.run(
    [
      prompt,
      'Use the knolo MCP tools (knolo_search, knolo_get, knolo_verify) to ground answers.',
      'Cite imageId, objectId, stateRoot, and the qr_ receiptId.',
      'A receipt is an integrity check. It does not mean a claim is proven.',
    ].join(' ')
  );
  return turn.finalResponse;
}
