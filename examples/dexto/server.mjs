import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServerConfigSchema } from '@dexto/core';

const bin = fileURLToPath(
  new URL('../bin/knolo-mcp.mjs', import.meta.resolve('@knolo/mcp'))
);

// The host owns the manager. It can open more connections and closes them together.
export async function connectKnolo(manager, connectionId, configPath) {
  if (!isAbsolute(configPath)) {
    throw new Error('Expected an absolute Knolo configuration path');
  }
  if (
    manager
      .getConfiguredServerStatuses()
      .some(({ name }) => name === connectionId)
  ) {
    throw new Error(connectionId + ' is already configured');
  }
  manager.configureServer(
    connectionId,
    McpServerConfigSchema.parse({
      type: 'stdio',
      command: process.execPath,
      args: [bin, '--config', configPath],
    })
  );

  await manager.connectConfiguredServer(connectionId);

  // A second MCP server can expose the very same names.
  const descriptors = manager.getToolDescriptors();
  function bind(name) {
    const tool = descriptors.find(
      ({ identity }) =>
        identity.connectionId === connectionId && identity.toolName === name
    );
    if (!tool) throw new Error('Missing ' + name + ' on ' + connectionId);
    return async (args) => {
      const result = await manager.callToolDirect({
        identity: tool.identity,
        arguments: args,
      });
      if (result.isError || !result.structuredContent) {
        throw new Error(connectionId + ' failed to return ' + name + ' data');
      }
      return result.structuredContent;
    };
  }

  return {
    connectionId,
    search: bind('knolo_search'),
    verify: bind('knolo_verify'),
  };
}
