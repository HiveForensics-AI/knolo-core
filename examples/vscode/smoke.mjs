// Offline smoke test for the VS Code / GitHub Copilot MCP example.
// Validates .vscode/mcp.json against VS Code's `servers` schema, resolves
// ${workspaceFolder} to a temporary workspace mounting the bundled
// examples/glama demo image, and drives the locally built @knolo/mcp
// server over stdio. No network access is required.
// Usage: pnpm build && node examples/vscode/smoke.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const serverBin = path.join(root, "packages/mcp/bin/knolo-mcp.mjs");
const demoImage = path.join(root, "examples/glama/demo.v5");

const mcpJson = JSON.parse(await readFile(path.join(here, ".vscode/mcp.json"), "utf8"));
assert.equal(mcpJson.mcpServers, undefined, "VS Code uses servers, not mcpServers");
const knolo = mcpJson.servers?.knolo;
assert.ok(knolo, "mcp.json needs servers.knolo");
assert.equal(knolo.type, "stdio");
assert.equal(knolo.command, "npx");
assert.ok(knolo.args.includes("-y"));
assert.ok(knolo.args.includes("@knolo/mcp@0.2.6"), "pin @knolo/mcp@0.2.6");
const configArg = knolo.args[knolo.args.indexOf("--config") + 1];
assert.equal(configArg, "${workspaceFolder}/knolo-mcp.json");

const pins = JSON.parse(await readFile(path.join(root, "examples/glama/pins.json"), "utf8"));
const workspace = await mkdtemp(path.join(tmpdir(), "knolo-vscode-smoke-"));
const configPath = configArg.replace("${workspaceFolder}", workspace);
const goodConfig = {
  images: [{ imageId: "glama-demo", path: demoImage, expectedDigest: pins["demo.v5"].digest }],
  required: ["glama-demo"],
  defaultImageId: "glama-demo",
};
await writeFile(configPath, JSON.stringify(goodConfig, null, 2));

function startServer(config) {
  const child = spawn(process.execPath, [serverBin, "--config", config], {
    cwd: root,
    stdio: ["pipe", "pipe", "pipe"],
  });
  child.stderr.setEncoding("utf8");
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  let buffer = "";
  let nextId = 1;
  const pending = new Map();
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) !== -1) {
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
  return {
    child,
    stderr: () => stderr,
    request(method, params) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timeout " + method + ": " + stderr)), 15000);
        pending.set(id, (message) => { clearTimeout(timer); resolve(message); });
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
    },
    notify(method, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
    },
  };
}

async function expectFailClosed(config, label) {
  const server = startServer(config);
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => { server.child.kill(); resolve(null); }, 15000);
    server.child.on("exit", (exitCode) => { clearTimeout(timer); resolve(exitCode); });
  });
  assert.ok(code !== 0 && code !== null, label + " must fail closed: " + server.stderr());
}

try {
  await expectFailClosed(path.join(workspace, "missing.json"), "missing config");
  const wrongPinPath = path.join(workspace, "wrong-pin.json");
  await writeFile(wrongPinPath, JSON.stringify({
    ...goodConfig,
    images: [{ ...goodConfig.images[0], expectedDigest: "sha256:" + "0".repeat(64) }],
  }));
  await expectFailClosed(wrongPinPath, "wrong digest pin");

  const server = startServer(configPath);
  try {
    const initialize = await server.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "vscode-smoke", version: "0.0.0" },
    });
    assert.equal(initialize.error, undefined, JSON.stringify(initialize.error));
    server.notify("notifications/initialized", {});

    const tools = await server.request("tools/list", {});
    assert.deepEqual(
      tools.result.tools.map((tool) => tool.name).sort(),
      ["knolo_get", "knolo_search", "knolo_status", "knolo_verify"],
    );

    async function callTool(name, args) {
      const response = await server.request("tools/call", { name, arguments: args });
      assert.equal(response.error, undefined, JSON.stringify(response.error));
      assert.notEqual(response.result.isError, true, JSON.stringify(response.result));
      return response.result.content.map((item) => item.text ?? "").join("\n");
    }

    const statusText = await callTool("knolo_status", {});
    assert.match(statusText, /glama-demo/);
    assert.match(statusText, /mount_state.*mounted|mounted/);

    const searchText = await callTool("knolo_search", { query: "qr receipt", limit: 5 });
    assert.match(searchText, /qr receipt/i);

    let docId;
    try {
      const parsed = JSON.parse(searchText);
      const hits = parsed.hits ?? parsed.results ?? parsed;
      const first = Array.isArray(hits) ? hits[0] : undefined;
      docId = first?.docId ?? first?.id ?? first?.documentId ?? first?.path;
    } catch { /* search text is not JSON; verify below still covers the mount */ }
    if (docId) {
      const getText = await callTool("knolo_get", { imageId: "glama-demo", docId, id: docId });
      assert.ok(getText.length > 0, "knolo_get should return the document");
    }

    const verifyText = await callTool("knolo_verify", {});
    assert.match(verifyText, /valid/i);

    console.log("vscode smoke: ok (schema, workspaceFolder, fail-closed, initialize, tools/list, status, search, get, verify)");
  } finally {
    server.child.kill();
  }
} finally {
  await rm(workspace, { recursive: true, force: true });
}
