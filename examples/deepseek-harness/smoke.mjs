// DeepSeek Harness (DSH) MCP stdio smoke for @knolo/mcp.
// Usage:
//   KNOLO_MCP_CONFIG=/abs/path/knolo-mcp.json node examples/deepseek-harness/smoke.mjs [query]
// Optional: KNOLO_MCP_BIN=/abs/path/to/knolo-mcp.mjs (avoids needing npm/npx in a sandbox).
import {spawn} from "node:child_process";
import readline from "node:readline";

const config = process.env.KNOLO_MCP_CONFIG;
if (!config) { console.error("Set KNOLO_MCP_CONFIG to an absolute knolo-mcp.json path"); process.exit(2); }
const entry = process.env.KNOLO_MCP_BIN;
const command = entry ? process.execPath : "npx";
const args = entry ? [entry] : ["-y", "@knolo/mcp@0.2.6", "--config", config];
const child = spawn(command, args, {env: {...process.env, KNOLO_MCP_CONFIG: config}, stdio: ["pipe", "pipe", "pipe"]});
let stderr = "";
child.stderr.on("data", d => { stderr += d.toString(); });
const rl = readline.createInterface({input: child.stdout});
let nextId = 0;
const pending = new Map();
rl.on("line", line => {
  let msg; try { msg = JSON.parse(line); } catch { return; }
  if (msg.id !== undefined && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
});
function request(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("timeout: " + method)); }, 60000);
    pending.set(id, m => { clearTimeout(timer); resolve(m); });
    child.stdin.write(JSON.stringify({jsonrpc: "2.0", id, method, params: params || {}}) + String.fromCharCode(10));
  });
}
function textOf(result) { const c = (result && result.content) || []; const t = c.find(x => x && x.type === "text"); return t ? t.text : JSON.stringify(result); }
try {
  const init = await request("initialize", {protocolVersion: "2025-06-18", capabilities: {}, clientInfo: {name: "dsh-knolo-smoke", version: "0.1"}});
  console.log("INIT", init.result.serverInfo.name, init.result.serverInfo.version);
  child.stdin.write(JSON.stringify({jsonrpc: "2.0", method: "notifications/initialized"}) + String.fromCharCode(10));
  const tl = await request("tools/list", {});
  const tools = (tl.result.tools || []).map(t => t.name);
  console.log("TOOLS", tools.length, tools.join(","));
  const status = await request("tools/call", {name: "knolo_status", arguments: {}});
  console.log("STATUS", textOf(status.result).slice(0, 500));
  const query = process.argv[2] || "knolo";
  const search = await request("tools/call", {name: "knolo_search", arguments: {query}});
  console.log("SEARCH_QUERY", query);
  console.log("SEARCH", textOf(search.result).slice(0, 700));
  const verify = await request("tools/call", {name: "knolo_verify", arguments: {}});
  console.log("VERIFY", textOf(verify.result).slice(0, 500));
} catch (e) {
  console.error("KNOLO_SMOKE_FAILED", e.message, stderr.slice(0, 500));
  process.exitCode = 1;
}
child.kill();
