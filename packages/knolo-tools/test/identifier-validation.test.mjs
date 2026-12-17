import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloOpenClawService } from '../dist/index.js';

const HEX64 = 'a'.repeat(64);
const STATE_ROOT = `sha256-${'b'.repeat(64)}`;

function makeConfig(dir, mountId) {
  return {
    auditDir: path.join(dir, 'audit'),
    mounts: [
      {
        id: mountId,
        path: path.join(dir, 'pack.knolo'),
        sha256: HEX64,
        stateRoot: STATE_ROOT,
        policyPath: path.join(dir, 'policy.json'),
        agents: ['agent-1'],
        principal: 'principal-1',
      },
    ],
  };
}

test('KnoloOpenClawService.create rejects "." and ".." mount IDs', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-tools-id-'));
  try {
    for (const badId of ['.', '..']) {
      await assert.rejects(
        () => KnoloOpenClawService.create(makeConfig(dir, badId)),
        (err) =>
          err?.code === 'IMAGE_INVALID' &&
          /Knolo mount IDs must be unique and safe\./.test(err.message)
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('writeEvidenceReceipt rejects "." and ".." imageId values', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-tools-receipt-id-'));
  try {
    const service = new KnoloOpenClawService(makeConfig(dir, 'valid-mount'));
    for (const badId of ['.', '..']) {
      await assert.rejects(
        () =>
          service.writeEvidenceReceipt({
            imageId: badId,
            byteSha256: HEX64,
            stateRoot: STATE_ROOT,
            caller: { agentId: 'agent-1' },
            tool: 'knolo_kar_evaluate',
            graphSha256: null,
            outcome: 'SATISFIED',
          }),
        (err) =>
          err?.code === 'QUERY_INVALID' &&
          /Evidence receipt pins are invalid\./.test(err.message)
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
