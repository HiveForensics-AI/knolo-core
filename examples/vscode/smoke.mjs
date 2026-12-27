// Offline smoke test for the VS Code / GitHub Copilot MCP example (#303).
// Validates the shipped .vscode/mcp.json shape, then exercises the local
// @knolo/mcp stdio server end to end. No network and no VS Code required.
// Run from the repo root after `npm ci && npm run build`:
//   node examples/vscode/smoke.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildImage } from "../../packages/core/dist/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const mcpEntry = path.join(repoRoot, "packages/mcp/dist/index.js");

// --- 1. Validate the shipped VS Code config -------------------------------
// VS Code reads a `servers` map from .vscode/mcp.json (unlike the
// `mcpServers` key used by Windsurf/Cursor) and supports `inputs` prompts
// referenced as ${input:<id>} so no machine-specific path is committed.
const vscodeConfig = JSON.parse(
  await readFile(path.join(here, ".vscode/mcp.json"), "utf8"),
);
assert.equal(vscodeConfig.mcpServers, undefined, "VS Code uses `servers`, not `mcpServers`");
const server = vscodeConfig.servers?.knolo;
assert.ok(server, "expected a `knolo` server in .vscode/mcp.json");
assert.equal(server.type, "stdio");
assert.equal(server.command, "npx");
assert.deepEqual(server.args.slice(0, 3), ["-y", "@knolo/mcp@0.2.6", "--config"]);
const configArg = server.args[3];
const inputMatch = /^\$\{input:([A-Za-z0-9_-]+)\}$/.exec(configArg ?? "");
assert.ok(inputMatch, "config path should come from a VS Code input prompt");
const input = (vscodeConfig.inputs ?? []).find((entry) => entry.id === inputMatch[1]);
assert.ok(input, `input ${inputMatch[1]} must be declared in the inputs array`);
assert.equal(input.type, "promptString");
console.log("ok - .vscode/mcp.json is a valid VS Code stdio config for @knolo/mcp@0.2.6");

// --- 2. Build a tiny pinned image and a mount config ----------------------
const dir = await mkdtemp(path.join(tmpdir(), "knolo-vscode-"));
let child;
try {
  const imagePath = path.join(dir, "vscode-notes.knolo");
  const built = await buildImage({
    name: "vscode-notes",
    docs: [
      {
        path: "vscode.md",
        text: "# VS Code notes\n\nKnolo mounts pinned knowledge in VS Code over MCP.\n",
      },
    ],
  });
  await writeFile(imagePath, built.bytes);
  const mountConfigPath = path.join(dir, "knolo-mcp.json");
  await writeFile(
    mountConfigPath,
    JSON.stringify(
      { mounts: [{ id: "vscode-notes", path: imagePath, pin: built.pin }] },
      null,
      2,
    ),
  );

  // --- 3. Drive the local MCP server over stdio ---------------------------
  child = spawn(process.execPath, [mcpEntry, "--config", mountConfigPath], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  let buffer = "";
  const waiters = new Map();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const waiter = waiters.get(message.id);
      if (waiter) {
        waiters.delete(message.id);
        waiter(message);
      }
    }
  });

  let nextId = 1;
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(
        () => reject(new Error(`timeout waiting for ${method}; stderr: ${stderr}`)),
        15000,
      );
      waiters.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${JSON.stringify(message.error)}`));
        else resolve(message.result);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  const notify = (method, params) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);

  const initialized = await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "knolo-vscode-smoke", version: "0.1.0" },
  });
  assert.ok(initialized.serverInfo?.name, "initialize should return serverInfo");
  notify("notifications/initialized", {});
  console.log(`ok - initialize (${initialized.serverInfo.name})`);

  const { tools } = await request("tools/list", {});
  const toolNames = tools.map((tool) => tool.name).sort();
  assert.deepEqual(toolNames, ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]);
  console.log(`ok - tools/list (${toolNames.join(", ")})`);

  const callTool = async (name, args) => {
    const result = await request("tools/call", { name, arguments: args });
    assert.notEqual(result.isError, true, `${name} returned an error`);
    return JSON.parse(result.content[0].text);
  };

  const status = await callTool("knolo_status", {});
  assert.equal(status.mounts?.[0]?.id, "vscode-notes");
  assert.equal(status.mounts?.[0]?.pin, built.pin);
  console.log("ok - knolo_status reports the pinned vscode-notes mount");

  const search = await callTool("knolo_search", { query: "VS Code MCP" });
  assert.ok(search.hits?.length >= 1, "knolo_search should find the VS Code note");
  assert.match(JSON.stringify(search.hits), /VS Code/);
  console.log(`ok - knolo_search returned ${search.hits.length} hit(s)`);

  console.log("vscode smoke: PASS");
} finally {
  child?.kill();
  await rm(dir, { recursive: true, force: true });
}
