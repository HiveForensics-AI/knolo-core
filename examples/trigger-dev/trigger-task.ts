// Trigger.dev v3/v4 task definition wrapping @knolo/mcp@0.2.7 over stdio.
// Place this file in your Trigger.dev project (for example src/trigger/knolo-search.ts)
// and set KNOLO_MCP_CONFIG to an absolute path inside the worker container.
// A receipt is an integrity check. It does not mean a claim is proven.
import { task } from '@trigger.dev/sdk';
import { createKnoloTriggerTask } from './knolo-task.mjs';

export const knoloVerifiedSearch = createKnoloTriggerTask(task, {
  id: 'knolo-verified-search',
  configPath: process.env.KNOLO_MCP_CONFIG,
});
