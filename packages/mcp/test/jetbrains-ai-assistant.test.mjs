import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  runJetBrainsSmoke,
  validateJetBrainsConfig,
} from '../../../examples/jetbrains-ai-assistant/smoke.mjs';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

test('JetBrains AI Assistant MCP config pins @knolo/mcp@0.2.5 over stdio', async () => {
  const config = await validateJetBrainsConfig();
  assert.deepEqual(config.mcpServers.knolo, {
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.5', '--config', '/absolute/knolo-mcp.json'],
  });
});

test('JetBrains AI Assistant docs state integrity and fail-closed boundaries', () => {
  const doc = readFileSync(
    path.join(repoRoot, 'docs/integrations/jetbrains-ai-assistant.md'),
    'utf8'
  );
  const readme = readFileSync(
    path.join(repoRoot, 'examples/jetbrains-ai-assistant/README.md'),
    'utf8'
  );
  for (const text of [doc, readme]) {
    assert.match(text, /@knolo\/mcp@0\.2\.5/);
    assert.match(
      text,
      /A receipt is an integrity check\. It does not mean a claim is proven\./
    );
    assert.match(text, /Tool arguments cannot\s+set the caller/);
    assert.match(text, /fails\s+closed/i);
  }
});

test('JetBrains AI Assistant offline stdio smoke verifies tools, receipts, and fail-closed guards', async () => {
  const summary = await runJetBrainsSmoke();
  assert.equal(summary.ok, true);
  assert.equal(summary.host, 'jetbrains-ai-assistant');
  assert.equal(summary.modelCalled, false);
  assert.deepEqual(summary.tools, [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  assert.match(summary.receiptId, /^qr_[a-f0-9]{24}$/);
  assert.equal(summary.receiptBundleVerified, true);
  assert.equal(summary.citationVersion, 'knolo-verified-answer-v1');
  assert.deepEqual(summary.failClosedChecks, {
    missingConfig: true,
    relativeConfig: true,
    tamperedImagePin: true,
    mismatchedStateRoot: true,
  });
});
