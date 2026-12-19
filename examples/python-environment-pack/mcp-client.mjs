import { spawn } from 'node:child_process';
import readline from 'node:readline';

// Small offline stdio client, using the same framing as mcp-stdio-client.
export async function connect(server, config) {
  const child = spawn(process.execPath, [server, '--config', config], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  let sequence = 0;
  let stderr = '';
  child.stderr.on('data', (data) => {
    stderr += data;
  });
  const fail = (error) => {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  child.on('error', fail);
  child.stdin.on('error', fail);
  child.on('exit', (code) => fail(new Error(`MCP exited ${code}: ${stderr}`)));
  lines.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  });
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP timeout: ${method}`));
      }, 15000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      send({ jsonrpc: '2.0', id, method, params });
    });
  const close = () => {
    fail(new Error('MCP client closed'));
    lines.close();
    child.stdin.end();
    child.kill();
  };
  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'python-environment-pack', version: '1.0.0' },
    });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  } catch (error) {
    close();
    throw error;
  }
  return {
    close,
    async call(name, args) {
      const result = await request('tools/call', { name, arguments: args });
      if (result.isError) throw new Error(JSON.stringify(result));
      return (
        result.structuredContent ??
        JSON.parse(result.content.find((c) => c.type === 'text').text)
      );
    },
  };
}
