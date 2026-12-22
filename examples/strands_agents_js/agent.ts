// Run explicitly with a configured Strands model provider. Calls may incur charges.
import { Agent } from '@strands-agents/sdk';
import { knoloClient } from './server.ts';

const client = await knoloClient();
const agent = new Agent({tools: [client]});
try {
  const result = await agent.invoke('Search the pinned policy for enterprise refunds. Cite the retrieved passage.');
  console.log(result);
} finally {
  await agent.shutdown();
}
