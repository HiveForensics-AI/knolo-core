import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LettaAgentClient } from "@letta-ai/letta-agent-sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const prepareFixture = path.join(
  repoRoot,
  "examples/google_adk_python/prepare-fixture.mjs",
);
const mcpBin = path.join(repoRoot, "packages/mcp/bin/knolo-mcp.mjs");
const expectedTools = [
  "knolo_get",
  "knolo_search",
  "knolo_status",
  "knolo_verify",
];
const expectedLettaTools = expectedTools.map(
  (name) => `mcp__knolo__${name}`,
);

function parseToolBody(result, name) {
  assert.ok(result && typeof result === "object", `${name} returned no result`);
  assert.notEqual(result.isError, true, `${name} returned an MCP error`);
  if (
    result.structuredContent &&
    typeof result.structuredContent === "object" &&
    !Array.isArray(result.structuredContent)
  ) {
    return result.structuredContent;
  }
  const text = (result.content ?? []).find((item) => item.type === "text")?.text;
  assert.equal(typeof text, "string", `${name} returned no text payload`);
  return JSON.parse(text);
}

async function runDirectMcpChecks(configPath, auditDir, missingConfig) {
  const missing = spawnSync(
    process.execPath,
    [mcpBin, "--config", missingConfig],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(missing.status, 0, "missing Knolo config must fail closed");

  const child = spawn(process.execPath, [mcpBin, "--config", configPath], {
    cwd: repoRoot,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdoutBuffer = "";
  let stderr = "";
  let nextId = 1;
  const pending = new Map();

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk;
    const lines = stdoutBuffer.split("\n");
    stdoutBuffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      if (message.id !== undefined && pending.has(message.id)) {
        const waiter = pending.get(message.id);
        pending.delete(message.id);
        clearTimeout(waiter.timer);
        if (message.error) {
          waiter.reject(new Error(message.error.message ?? JSON.stringify(message.error)));
        } else {
          waiter.resolve(message.result);
        }
      }
    }
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  function request(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for ${method}. ${stderr}`));
      }, 15000);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`,
      );
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`,
    );
  }

  try {
    await request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "knolo-letta-sdk-smoke", version: "1.0.0" },
    });
    notify("notifications/initialized");

    const listed = await request("tools/list");
    const names = (listed.tools ?? []).map((tool) => tool.name).sort();
    for (const name of expectedTools) {
      assert.ok(names.includes(name), `missing MCP tool ${name}`);
    }

    const searchResult = await request("tools/call", {
      name: "knolo_search",
      arguments: { query: "enterprise refunds", limit: 4 },
    });
    const search = parseToolBody(searchResult, "knolo_search");
    assert.ok(Array.isArray(search.hits) && search.hits.length > 0);
    const excerpt = String(search.hits[0].excerpt ?? "");
    assert.ok(
      excerpt.includes("Annual enterprise refunds"),
      `unexpected search excerpt: ${excerpt}`,
    );
    assert.ok(Array.isArray(search.receipts) && search.receipts.length > 0);
    const receiptId = search.receipts[0].receiptId;
    assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

    const receiptFiles = await readdir(auditDir);
    assert.ok(
      receiptFiles.includes(`${receiptId}.json`),
      "search receipt must be persisted in auditDir",
    );
    const receipt = JSON.parse(
      await readFile(path.join(auditDir, `${receiptId}.json`), "utf8"),
    );
    assert.equal(receipt.version, "openclaw-knolo-query-v1");

    const verifyResult = await request("tools/call", {
      name: "knolo_verify",
      arguments: {},
    });
    const verification = parseToolBody(verifyResult, "knolo_verify");
    assert.ok(
      Array.isArray(verification.results) &&
        verification.results.some((item) => item.valid === true),
      "knolo_verify must report the pinned image as valid",
    );

    return { names, excerpt, receiptId, imageVerified: true };
  } finally {
    child.stdin.end();
    child.kill();
    for (const waiter of pending.values()) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("MCP process closed"));
    }
  }
}

const tempRoot = await mkdtemp(path.join(os.tmpdir(), "knolo-letta-sdk-"));
const home = path.join(tempRoot, "home");
const fixtureDir = path.join(tempRoot, "fixture");
await mkdir(home, { recursive: true });
await mkdir(fixtureDir, { recursive: true });

const fixture = spawnSync(
  process.execPath,
  [prepareFixture, fixtureDir],
  { cwd: repoRoot, encoding: "utf8" },
);
assert.equal(fixture.status, 0, fixture.stderr);
const configPath = fixture.stdout.trim();
assert.ok(path.isAbsolute(configPath), "fixture config path must be absolute");
const config = JSON.parse(await readFile(configPath, "utf8"));
assert.ok(path.isAbsolute(config.auditDir), "auditDir must be absolute");

const originalHome = process.env.HOME;
process.env.HOME = home;
const client = new LettaAgentClient({ backend: "local" });

try {
  const agentId = await client.createAgent({
    name: "knolo-mcp-sdk-smoke",
    persona: "A test agent used only to verify session-scoped MCP discovery.",
    baseTools: [],
    memfs: false,
  });

  let discoveredTools;
  {
    await using session = client.createSession(agentId, {
      mcpServers: {
        knolo: {
          command: process.execPath,
          args: [mcpBin, "--config", configPath],
        },
      },
      toolset: { base: "none" },
    });
    const state = await session.bootstrapState();
    discoveredTools = state.tools ?? [];
    for (const name of expectedLettaTools) {
      assert.ok(
        discoveredTools.includes(name),
        `Letta session did not discover ${name}: ${JSON.stringify(discoveredTools)}`,
      );
    }
  }

  const direct = await runDirectMcpChecks(
    configPath,
    config.auditDir,
    path.join(tempRoot, "missing-knolo-mcp.json"),
  );

  process.stdout.write(
    `${JSON.stringify(
      {
        ok: true,
        sdk: "@letta-ai/letta-agent-sdk@0.8.114",
        lettaTools: expectedLettaTools,
        discoveredTools,
        mcpTools: direct.names,
        receiptId: direct.receiptId,
        imageVerified: direct.imageVerified,
        modelCalled: false,
        missingConfigFailedClosed: true,
      },
      null,
      2,
    )}\n`,
  );
} finally {
  await client.close();
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  await rm(tempRoot, { recursive: true, force: true });
}
