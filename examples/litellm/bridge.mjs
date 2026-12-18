import { spawn } from 'node:child_process';
import readline from 'node:readline';

/**
 * Convert an MCP tool descriptor from `@knolo/mcp` (`tools/list`) into an
 * OpenAI / LiteLLM `/v1/chat/completions` function tool definition.
 */
export function mcpToolToLiteLLMTool(mcpTool) {
  if (
    !mcpTool ||
    typeof mcpTool !== 'object' ||
    typeof mcpTool.name !== 'string'
  ) {
    throw new TypeError('MCP tool definition requires a string name.');
  }
  const inputSchema =
    mcpTool.inputSchema && typeof mcpTool.inputSchema === 'object'
      ? mcpTool.inputSchema
      : { type: 'object', properties: {}, additionalProperties: false };
  return {
    type: 'function',
    function: {
      name: mcpTool.name,
      description:
        typeof mcpTool.description === 'string' ? mcpTool.description : '',
      parameters: inputSchema,
    },
  };
}

/**
 * Stdio bridge connecting LiteLLM / OpenAI-compatible tool-call loops to a
 * pinned `@knolo/mcp` server process without network proxies or hosted vector DBs.
 */
export class KnoloLiteLLMBridge {
  constructor({ mcpBin, configPath, timeoutMs = 15000 }) {
    this.mcpBin = mcpBin;
    this.configPath = configPath;
    this.timeoutMs = timeoutMs;
    this.child = null;
    this.rl = null;
    this.pending = new Map();
    this.nextId = 1;
    this.stderr = '';
  }

  async connect() {
    this.child = spawn(
      process.execPath,
      [this.mcpBin, '--config', this.configPath],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    this.child.stderr.on('data', (chunk) => {
      this.stderr += chunk.toString('utf8');
    });
    this.rl = readline.createInterface({
      input: this.child.stdout,
      crlfDelay: Infinity,
    });
    this.rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        return;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          entry.reject(
            new Error(msg.error.message || JSON.stringify(msg.error))
          );
        } else {
          entry.resolve(msg.result);
        }
      }
    });

    await this.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'knolo-litellm-bridge', version: '1.0.0' },
    });
    this.notify('notifications/initialized');
  }

  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for MCP ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.child.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  notify(method, params = {}) {
    this.child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`
    );
  }

  async listLiteLLMTools() {
    const listed = await this.request('tools/list');
    return (listed.tools || []).map(mcpToolToLiteLLMTool);
  }

  /**
   * Execute an OpenAI / LiteLLM `tool_call` (`{ id, type: 'function', function: { name, arguments } }`)
   * against `@knolo/mcp` and return both the OpenAI `role: 'tool'` message and parsed payload.
   */
  async executeToolCall(toolCall) {
    const fn = toolCall?.function;
    if (!fn || typeof fn.name !== 'string') {
      throw new TypeError('LiteLLM tool_call is missing function.name.');
    }
    const parsedArgs =
      typeof fn.arguments === 'string'
        ? JSON.parse(fn.arguments || '{}')
        : (fn.arguments ?? {});
    const res = await this.request('tools/call', {
      name: fn.name,
      arguments: parsedArgs,
    });
    const textBlock =
      (res.content || []).find((item) => item.type === 'text')?.text || '{}';
    const payload = res.structuredContent || JSON.parse(textBlock);
    return {
      isError: Boolean(res.isError),
      payload,
      toolMessage: {
        role: 'tool',
        tool_call_id: String(toolCall.id ?? `call_${fn.name}`),
        name: fn.name,
        content: JSON.stringify(payload),
      },
    };
  }

  async close() {
    for (const [, entry] of this.pending) {
      entry.reject(new Error('Bridge closed.'));
    }
    this.pending.clear();
    if (this.rl) this.rl.close();
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
  }
}
