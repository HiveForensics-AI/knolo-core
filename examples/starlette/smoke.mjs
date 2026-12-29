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
const adapterPy = readFileSync(path.join(dir, 'app.py'), 'utf8');
assert.match(clientPy, /@knolo\/mcp@0\.2\.6/);
assert.match(readme, /@knolo\/mcp@0\.2\.6/);
assert.match(
  readme,
  /A receipt is an integrity check\. It does not mean a claim is proven\./
);
assert.doesNotMatch(readme, /127\.0\.0\.1|localhost:\d/);
assert.ok(adapterPy.includes('KnoloStdioClient'));

const pythonBin = ['python3', 'python'].find(
  (c) => spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0
);
assert.ok(pythonBin, 'python3 or python must be available');

const workDir = mkdtempSync(path.join(tmpdir(), 'knolo-starlette-smoke-'));
try {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'starlette:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'starlette:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: 'starlette-smoke',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'source: runbook/refunds.md\nlocator: line 1\n\nAnnual enterprise refunds require VP Finance approval within 14 days.'
        ),
        meta: { scope: 'docs', path: 'runbook/refunds.md', locator: 'line 1' },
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
    agentId: 'starlette-example',
    auditDir,
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256,
        stateRoot: image.stateRoot,
        policyPath,
        principal: 'starlette:reader',
        agents: ['starlette-example'],
      },
    ],
  };
  const configPath = path.join(workDir, 'knolo-mcp.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));
  const blocker = path.join(workDir, 'not-a-directory');
  writeFileSync(blocker, 'blocked');
  const blockedCfg = path.join(workDir, 'knolo-mcp-blocked.json');
  writeFileSync(
    blockedCfg,
    JSON.stringify({ ...config, auditDir: path.join(blocker, 'audit') })
  );
  const badPinCfg = path.join(workDir, 'knolo-mcp-badpin.json');
  writeFileSync(
    badPinCfg,
    JSON.stringify({
      ...config,
      mounts: [{ ...config.mounts[0], sha256: '0'.repeat(64) }],
    })
  );

  const py = `
import json, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(dir)})
from mcp_stdio import KnoloMcpError, KnoloStdioClient

with KnoloStdioClient(Path(${JSON.stringify(configPath)})) as c:
    tools = c.list_tools()
    for t in ("knolo_get", "knolo_search", "knolo_status", "knolo_verify"):
        assert t in tools
    search = c.search("refunds", limit=1)
    rid = search["receipts"][0]["receiptId"]
    assert rid.startswith("qr_") and "VP Finance" in json.dumps(search["hits"])
    assert c.verify("docs")["results"][0]["valid"] is True

try:
    with KnoloStdioClient(Path(${JSON.stringify(blockedCfg)})) as c:
        c.search("refunds", limit=1)
    raise SystemExit("blocked auditDir did not fail closed")
except KnoloMcpError as exc:
    assert exc.code == "AUDIT_UNAVAILABLE" and "VP Finance" not in str(exc)

try:
    with KnoloStdioClient(Path(${JSON.stringify(badPinCfg)})) as c:
        c.search("refunds", limit=1)
    raise SystemExit("bad pin did not fail closed")
except KnoloMcpError as exc:
    assert "VP Finance" not in str(exc)

print(json.dumps({"ok": True, "receiptId": rid}))
`;
  const res = spawnSync(pythonBin, ['-c', py], {
    encoding: 'utf8',
    env: {
      ...process.env,
      KNOLO_MCP_COMMAND: process.execPath,
      KNOLO_MCP_ARGS: JSON.stringify([mcpBin]),
    },
    timeout: 30_000,
  });
  if (res.status !== 0) {
    throw new Error(`starlette python smoke failed: ${res.stderr}`);
  }
  const out = JSON.parse(res.stdout.trim());
  assert.equal(out.ok, true);
  assert.match(out.receiptId, /^qr_[a-f0-9]{24}$/);
  console.log(`starlette smoke ok: receiptId=${out.receiptId}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
