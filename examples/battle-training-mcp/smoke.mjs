#!/usr/bin/env node
/**
 * Zero-dependency Streamable HTTP MCP smoke + deterministic Markdown brief
 * generator for grounding a Knolo Knowledge Image with live read-only data
 * from https://api.battle.training/mcp (no API key or Authorization header).
 */

const DEFAULT_MCP_URL = process.env.BATTLE_TRAINING_MCP_URL || 'https://api.battle.training/mcp';
const PROTOCOL_VERSION = '2025-03-26';

export function parseMcpResponse(raw, contentType = '') {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    return lines.length ? JSON.parse(lines[lines.length - 1]) : null;
  }
  return JSON.parse(trimmed);
}

export async function rpcCall(url, method, params, state, { notification = false, fetchImpl = globalThis.fetch } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': state.protocolVersion,
  };
  if (state.sessionId) {
    headers['mcp-session-id'] = state.sessionId;
  }

  const body = notification
    ? { jsonrpc: '2.0', method, params }
    : { jsonrpc: '2.0', id: state.nextId++, method, params };

  const res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const sid = res.headers.get('mcp-session-id');
  if (sid) state.sessionId = sid;

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${method}: ${text.slice(0, 200)}`);
  }
  if (notification) return null;

  const parsed = parseMcpResponse(text, res.headers.get('content-type') || '');
  if (!parsed) throw new Error(`Empty response on ${method}`);
  if (parsed.error) throw new Error(`MCP error on ${method}: ${parsed.error.message || JSON.stringify(parsed.error)}`);
  return parsed.result;
}

export function extractText(toolResult) {
  const content = toolResult?.content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
    .map((item) => item.text)
    .join('\n');
}

export function renderKnowledgeBrief({ url, serverInfo, toolNames, leaderboardText }) {
  const lines = [
    '# Battle Training Live Arena Snapshot',
    '',
    `- Source MCP: ${url}`,
    `- Server: ${serverInfo?.name || 'unknown'} (${serverInfo?.version || 'n/a'})`,
    `- Exposed Tools (${toolNames.length}): ${toolNames.slice(0, 12).join(', ')}`,
    '',
    '## Leaderboard Excerpt',
    '',
    '```json',
    (leaderboardText || '{}').slice(0, 1200),
    '```',
    '',
  ];
  return lines.join('\n');
}

export async function runBattleTrainingSmoke(url = DEFAULT_MCP_URL, opts = {}) {
  const state = { protocolVersion: PROTOCOL_VERSION, sessionId: null, nextId: 1 };
  const init = await rpcCall(
    url,
    'initialize',
    {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'knolo-battle-training-smoke', version: '1.0.0' },
    },
    state,
    opts,
  );
  if (init?.protocolVersion) state.protocolVersion = init.protocolVersion;

  await rpcCall(url, 'notifications/initialized', {}, state, { ...opts, notification: true });
  const listRes = await rpcCall(url, 'tools/list', {}, state, opts);
  const toolNames = Array.isArray(listRes?.tools) ? listRes.tools.map((t) => t.name) : [];

  const targetTool = ['get_leaderboard', 'list_seasons', 'get_rules'].find((n) => toolNames.includes(n));
  let leaderboardText = '';
  if (targetTool) {
    const callRes = await rpcCall(url, 'tools/call', { name: targetTool, arguments: {} }, state, opts);
    leaderboardText = extractText(callRes);
  }

  const markdown = renderKnowledgeBrief({
    url,
    serverInfo: init?.serverInfo,
    toolNames,
    leaderboardText,
  });

  return {
    ok: true,
    url,
    serverInfo: init?.serverInfo || null,
    protocolVersion: state.protocolVersion,
    toolCount: toolNames.length,
    targetTool: targetTool || null,
    markdown,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runBattleTrainingSmoke()
    .then((res) => {
      console.log(
        JSON.stringify(
          {
            ok: res.ok,
            url: res.url,
            serverInfo: res.serverInfo,
            toolCount: res.toolCount,
            targetTool: res.targetTool,
            briefBytes: Buffer.byteLength(res.markdown, 'utf8'),
          },
          null,
          2,
        ),
      );
    })
    .catch((err) => {
      console.error(err.message || err);
      process.exitCode = 1;
    });
}
