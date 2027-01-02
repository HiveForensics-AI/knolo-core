import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../packages/core/dist/index.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dir, '..', '..');
const mcpBin = path.join(repoRoot, 'packages', 'mcp', 'bin', 'knolo-mcp.mjs');

const readme = readFileSync(path.join(dir, 'README.md'), 'utf8');
const clientPy = readFileSync(path.join(dir, 'mcp_stdio.py'), 'utf8');
const serverPy = readFileSync(path.join(dir, 'server.py'), 'utf8');

assert.match(clientPy, /@knolo\/mcp@0\.2\.6/);
assert.match(readme, /@knolo\/mcp@0\.2\.6/);
assert.match(
  readme,
  /A receipt is an integrity check\. It does not mean a claim is proven\./
);
assert.doesNotMatch(readme, /127\.0\.0\.1|localhost:\d/);
assert.match(serverPy, /def create_app/);
assert.match(serverPy, /status_code=503/);

const pythonBin = ['python3', 'python'].find((candidate) => {
  const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
  return probe.status === 0;
});
assert.ok(
  pythonBin,
  'python3 or python must be available to run FastAPI smoke'
);

const workDir = mkdtempSync(path.join(tmpdir(), 'knolo-fastapi-smoke-'));
try {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'fastapi:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'fastapi:reader',
        kind: 'chunk',
      },
    ],
  };

  const image = createKnowledgeImageV5({
    actor: 'fastapi-smoke',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'source: runbook/refunds.md\nlocator: line 1\n\nAnnual enterprise refunds require VP Finance approval within 14 days.'
        ),
        meta: {
          scope: 'docs',
          path: 'runbook/refunds.md',
          locator: 'line 1',
        },
      },
    ],
  });

  const imagePath = path.join(workDir, 'docs.v5');
  const policyPath = path.join(workDir, 'policy.json');
  const auditDir = path.join(workDir, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, JSON.stringify(policy, null, 2));

  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  const config = {
    agentId: 'fastapi-example',
    auditDir,
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        principal: 'fastapi:reader',
        agents: ['fastapi-example'],
      },
    ],
  };
  const configPath = path.join(workDir, 'knolo-mcp.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));

  const blocker = path.join(workDir, 'not-a-directory');
  writeFileSync(blocker, 'blocked');
  const blockedConfigPath = path.join(workDir, 'knolo-mcp-blocked.json');
  writeFileSync(
    blockedConfigPath,
    JSON.stringify(
      { ...config, auditDir: path.join(blocker, 'audit') },
      null,
      2
    )
  );

  const badPinConfigPath = path.join(workDir, 'knolo-mcp-badpin.json');
  writeFileSync(
    badPinConfigPath,
    JSON.stringify(
      {
        ...config,
        mounts: [{ ...config.mounts[0], sha256: '0'.repeat(64) }],
      },
      null,
      2
    )
  );

  const pyScript = `
import json, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(dir)})
from mcp_stdio import KnoloMcpError, KnoloStdioClient

config_path = Path(${JSON.stringify(configPath)})
blocked_path = Path(${JSON.stringify(blockedConfigPath)})
badpin_path = Path(${JSON.stringify(badPinConfigPath)})

with KnoloStdioClient(config_path) as client:
    tools = client.list_tools()
    for expected in ("knolo_get", "knolo_search", "knolo_status", "knolo_verify"):
        assert expected in tools, f"missing tool {expected}: {tools}"
    status = client.status()
    assert status.get("ok") is True or "mounts" in status, f"bad status: {status}"
    search = client.search("refunds", limit=1)
    receipts = search.get("receipts", [])
    assert isinstance(receipts, list) and len(receipts) >= 1, f"missing receipts: {search}"
    receipt_id = receipts[0].get("receiptId")
    assert isinstance(receipt_id, str) and receipt_id.startswith("qr_"), f"bad receiptId: {search}"
    hits = search.get("hits", [])
    assert len(hits) == 1 and "VP Finance" in json.dumps(hits), f"unexpected hits: {search}"
    verified = client.verify("docs")
    results = verified.get("results", [])
    assert isinstance(results, list) and len(results) == 1 and results[0].get("valid") is True, f"verify failed: {verified}"

# Fail-closed check 1: unwritable auditDir must fail with AUDIT_UNAVAILABLE and leak no chunk text.
try:
    with KnoloStdioClient(blocked_path) as client:
        client.search("refunds", limit=1)
    raise SystemExit("blocked auditDir did not fail closed")
except KnoloMcpError as exc:
    assert exc.code == "AUDIT_UNAVAILABLE", f"expected AUDIT_UNAVAILABLE, got {exc.code}: {exc}"
    assert "VP Finance" not in str(exc), f"leaked chunk text on audit error: {exc}"

# Fail-closed check 2: wrong sha256 pin must fail closed without returning hits.
try:
    with KnoloStdioClient(badpin_path) as client:
        client.search("refunds", limit=1)
    raise SystemExit("bad sha256 pin did not fail closed")
except KnoloMcpError as exc:
    assert "VP Finance" not in str(exc), f"leaked chunk text on pin error: {exc}"

print(json.dumps({"ok": True, "receiptId": receipt_id, "tools": tools}))
`;

  const result = spawnSync(pythonBin, ['-c', pyScript], {
    encoding: 'utf8',
    env: {
      ...process.env,
      KNOLO_MCP_COMMAND: process.execPath,
      KNOLO_MCP_ARGS: JSON.stringify([mcpBin]),
    },
    timeout: 30_000,
  });

  if (result.status !== 0) {
    throw new Error(
      `FastAPI Python MCP smoke failed (exit ${result.status}):\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`
    );
  }
  const summary = JSON.parse(result.stdout.trim());
  assert.equal(summary.ok, true);
  assert.match(summary.receiptId, /^qr_[a-f0-9]{24}$/);
  console.log(
    `fastapi smoke ok: receiptId=${summary.receiptId} tools=${summary.tools.length}`
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
