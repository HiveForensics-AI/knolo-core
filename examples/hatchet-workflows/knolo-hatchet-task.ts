// Hatchet durable task handler for executing pinned Knolo MCP stdio lookups.
// Keeps read-only Knowledge Image queries idempotent and returns the exact
// qr_ audit receipt ID in task output for workflow observability.

import path from 'node:path';

export interface HatchetKnoloInput {
  imageId: string;
  query: string;
  limit?: number;
}

export interface HatchetKnoloWorkerSpec {
  workflowName: string;
  taskName: string;
  retries: number;
  mcpCommand: string;
  mcpArgs: readonly string[];
}

export function createHatchetKnoloTaskSpec(
  knoloConfigPath: string
): HatchetKnoloWorkerSpec {
  if (
    typeof knoloConfigPath !== 'string' ||
    !path.posix.isAbsolute(knoloConfigPath)
  ) {
    throw new Error('knoloConfigPath must be an absolute POSIX path');
  }
  return {
    workflowName: 'knolo-grounded-review',
    taskName: 'knolo-pinned-search',
    retries: 2,
    mcpCommand: 'npx',
    mcpArgs: Object.freeze([
      '-y',
      '@knolo/mcp@0.2.6',
      '--config',
      knoloConfigPath,
    ]),
  };
}
