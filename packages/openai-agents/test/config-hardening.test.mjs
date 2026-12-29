import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import {
  loadKnoloOpenAIAgentsConfigFile as load,
  parseKnoloOpenAIAgentsConfig as parse,
} from '../dist/config.js';

const H = 'a'.repeat(64);
const err = (c) => (e) => e instanceof KnoloPluginError && e.code === c;

test('rejects NUL/non-string paths, dirs, and oversized configs', async () => {
  const d = await mkdtemp(path.join(os.tmpdir(), 'knolo-oa-cfg-'));
  const m = {
    id: 'd',
    path: path.join(d, 'd.v5'),
    sha256: H,
    stateRoot: `sha256-${H}`,
    policyPath: path.join(d, 'p.json'),
    agents: ['mcp'],
    principal: 'r',
  };
  try {
    assert.throws(
      () => parse({ auditDir: `${d}\0a`, mounts: [m] }),
      err('IMAGE_INVALID')
    );
    for (const p of [null, 42, `${d}\0c.json`])
      await assert.rejects(() => load(p), err('QUERY_INVALID'));
    await assert.rejects(() => load(d), err('IMAGE_UNAVAILABLE'));
    const big = path.join(d, 'big.json');
    await writeFile(big, ' '.repeat(1024 * 1024 + 1));
    await assert.rejects(() => load(big), err('IMAGE_INVALID'));
  } finally {
    await rm(d, { recursive: true, force: true });
  }
});
