import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 } from '@knolo/core';
import { adoptExchangeReceipt } from '../dist/adopt.js';
import { receiptPath } from '../dist/paths.js';

test('adoptExchangeReceipt rejects oversized receipt files before reading them into memory', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-exchange-adopt-'));
  try {
    const receiptId = `sha256-${'b'.repeat(64)}`;
    const file = receiptPath(dir, receiptId);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(
      file,
      Buffer.alloc(KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1, 0)
    );

    const config = {
      configPath: path.join(dir, 'config.json'),
      identity: {
        principal: 'agent-b',
        keyId: 'agent-b-1',
        privateKeyPath: path.join(dir, 'key.pem'),
        keyringPath: path.join(dir, 'keyring.json'),
      },
      listen: { host: '127.0.0.1', port: 0 },
      tls: {
        certPath: path.join(dir, 'c.pem'),
        keyPath: path.join(dir, 'k.pem'),
      },
      storePath: path.join(dir, 'store'),
      peers: {},
      policy: {
        receive: {
          senders: ['agent-a'],
          kinds: ['knowledge-image'],
          maxBytes: 1024,
          namespaces: ['default'],
        },
        adopt: 'allow',
      },
    };

    await assert.rejects(
      () =>
        adoptExchangeReceipt(config, {
          receiptId,
          storePath: path.join(dir, 'adopted.v5'),
          homeDir: dir,
          now: 1000,
        }),
      /exceeds wire size limit/i
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
