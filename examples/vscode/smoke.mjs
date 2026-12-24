// Offline smoke test for the VS Code / GitHub Copilot MCP example.
//
// Validates .vscode/mcp.json against VS Code's `servers` schema, resolves
// ${workspaceFolder}, then drives the locally built @knolo/mcp server over
// stdio against the bundled examples/glama demo image. No network needed.
// Also checks fail-closed behaviour for a missing mount config and a
// wrong digest pin.
//
// Usage: pnpm build && node examples/vscode/smoke.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const serverEntry = join(repoRoot, "packages/mcp/dist/index.js");
const glamaDir = join(repoRoot, "examples/glama");
const glamaConfig = join(glamaDir, "knolo-mcp.json");

assert.ok(existsSync(serverEntry), "build first: pnpm build");

// 1. Validate the shipped .vscode/mcp.json (VS Code `servers` schema).
const mcpJson = JSON.parse(readFileSync(join(here, ".vscode/mcp.json"), "utf8"));
assert.ok(mcpJson.servers && typeof mcpJson.servers === "object", "mcp.json needs a servers object");
assert.equal(mcpJson.mcpServers, undefined, "VS Code uses servers, not mcpServers");
const knolo = mcpJson.servers.knolo;
assert.ok(knolo, "mcp.json needs servers.knolo");
assert.equal(knolo.type, "stdio");
assert.equal(knolo.command, "npx");
assert.ok(Array.isArray(knolo.args), "servers.knolo.args must be an array");
assert.ok(knolo.args.includes("@knolo/mcp@0.2.6"), "pin @knolo/mcp@0.2.6");
const configArg = knolo.args[knolo.args.indexOf("--config") + 1];
assert.equal(configArg, "${workspaceFolder}/knolo-mcp.json");
const resolvedConfig = configArg.replace("${workspaceFolder}", glamaDir);
assert.ok(existsSync(resolvedConfig), "resolved workspaceFolder config must exist for the demo");

function startServer(configPath) {
  const child = spawn(process.execPath, [serverEntry, "--config", configPath], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  let stderr = "";
  const pending = new Map();
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      if (message.id !== undefined && pending.has(message.id)) {
        pending.get(message.id)(message);
        pending.delete(message.id);
      }
    }
  });
  let nextId = 1;
  const request = (method, params = {}) => new Promise((resolvePromise, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => reject(new Error("timeout waiting for " + method + "; stderr: " + stderr)), 10000);
    pending.set(id, (message) => { clearTimeout(timer); resolvePromise(message); });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  const notify = (method, params = {}) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  };
  return { child, request, notify, stderr: () => stderr };
}

async function expectFailClosed(configPath, label) {
  const { child, stderr } = startServer(configPath);
  const code = await new Promise((resolvePromise) => {
    const timer = setTimeout(() => { child.kill(); resolvePromise(null); }, 10000);
    child.on("exit", (exitCode) => { clearTimeout(timer); resolvePromise(exitCode); });
  });
  assert.notEqual(code, 0, label + " must fail closed, stderr: " + stderr());
  assert.notEqual(code, null, label + " must exit instead of serving, stderr: " + stderr());
}

function toolPayload(message) {
  assert.equal(message.error, undefined, JSON.stringify(message.error));
  const text = message.result?.content?.find((item) => item.type === "text")?.text;
  assert.ok(text, "tool result needs text content");
  return JSON.parse(text);
}

// 2. Fail closed: missing mount config and wrong digest pin.
await expectFailClosed(join(glamaDir, "does-not-exist.json"), "missing config");
const tempDir = mkdtempSync(join(tmpdir(), "knolo-vscode-smoke-"));
try {
  const wrongPin = join(tempDir, "knolo-mcp.json");
  writeFileSync(wrongPin, JSON.stringify({
    mounts: [{
      name: "glama-demo",
      image: join(glamaDir, "demo.knowledge"),
      digest: "sha256:" + "0".repeat(64),
    }],
  }));
  await expectFailClosed(wrongPin, "wrong digest pin");
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

// 3. Happy path against the bundled demo image, fully offline.
const { child, request, notify } = startServer(resolvedConfig);
try {
  const init = await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "vscode-smoke", version: "0.0.0" },
  });
  assert.equal(init.error, undefined, JSON.stringify(init.error));
  notify("notifications/initialized");

  const tools = await request("tools/list");
  const names = tools.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"]);

  const status = toolPayload(await request("tools/call", { name: "knolo_status", arguments: {} }));
  assert.ok(JSON.stringify(status).includes("glama-demo"), "status should report the glama-demo mount");

  const search = toolPayload(await request("tools/call", {
    name: "knolo_search",
    arguments: { query: "glama" },
  }));
  const hits = search.hits ?? search.results ?? [];
  assert.ok(hits.length > 0, "search should return hits for the demo image");
  const first = hits[0];
  const docId = first.id ?? first.docId ?? first.documentId;
  assert.ok(docId, "search hit needs a document id");

  const doc = toolPayload(await request("tools/call", {
    name: "knolo_get",
    arguments: { id: docId },
  }));
  assert.ok(JSON.stringify(doc).length > 2, "knolo_get should return the document");

  const verifyArgs = first.citation ?? { id: docId, digest: first.digest ?? doc.digest };
  const verdict = toolPayload(await request("tools/call", {
    name: "knolo_verify",
    arguments: verifyArgs,
  }));
  assert.ok(verdict.ok === true || verdict.valid === true || verdict.verified === true,
    "knolo_verify should accept a citation from the pinned image: " + JSON.stringify(verdict));

  console.log("vscode smoke: ok (schema, fail-closed, initialize, tools/list, status, search, get, verify)");
} finally {
  child.kill();
}
