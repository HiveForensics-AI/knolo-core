// Host examples export this variable in the shell that may later run the tests.
export function mcpCliEnv(configPath) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    const key = process.platform === 'win32' ? name.toUpperCase() : name;
    if (key === 'KNOLO_MCP_CONFIG') delete env[name];
  }
  if (configPath !== undefined) env.KNOLO_MCP_CONFIG = configPath;
  return env;
}
