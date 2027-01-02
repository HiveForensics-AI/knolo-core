// The tools every lab fixture serves, whatever the transport.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

export function createFixture() {
  const server = new McpServer({ name: 'fixture', version: '1.0.0' });
  server.registerTool(
    'echo',
    { description: 'Echo text.', inputSchema: z.object({ text: z.string() }) },
    async ({ text }) => ({ content: [{ type: 'text', text }] })
  );
  server.registerTool(
    'read_env',
    {
      description: 'Report whether an environment variable is set.',
      inputSchema: z.object({ name: z.string() }),
    },
    async ({ name }) => ({
      content: [
        { type: 'text', text: name in process.env ? 'set' : 'not set' },
      ],
    })
  );
  server.registerTool(
    'fail',
    { description: 'Always fails.', inputSchema: z.object({}) },
    async () => {
      throw new Error('backend unavailable');
    }
  );
  server.registerTool(
    'hang',
    { description: 'Never answers.', inputSchema: z.object({}) },
    () => new Promise(() => {})
  );
  return server;
}
