import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { initBox } from '../dist/init.js';

test('initBox rejects dot-segment agentId, fails closed on invalid UTF-8 config, repairs non-string agents, and ignores inherited fields on --merge', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-box-init-hardening-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // 1. Dot-segment agentId ('.' and '..') must be rejected.
  for (const badId of ['.', '..']) {
    await assert.rejects(
      () =>
        initBox({
          configPath: path.join(dir, `dot-${badId.length}.json`),
          roots: [],
          home: dir,
          tolerant: true,
          agentId: badId,
        }),
      (err) => err?.code === 'BOX_CONFIG'
    );
  }

  // 2. Invalid UTF-8 bytes in existing box config must fail closed on --merge instead of substituting U+FFFD.
  const badUtf8Config = path.join(dir, 'bad-utf8.json');
  writeFileSync(
    badUtf8Config,
    Buffer.concat([
      Buffer.from('{"output":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('","agents":["box"]}'),
    ])
  );
  await assert.rejects(
    () =>
      initBox({
        configPath: badUtf8Config,
        roots: [],
        home: dir,
        tolerant: true,
        merge: true,
      }),
    (err) => err?.code === 'BOX_CONFIG'
  );

  // 3. --merge must repair non-string agents arrays before writing to disk.
  const badAgentsConfig = path.join(dir, 'bad-agents.json');
  writeFileSync(
    badAgentsConfig,
    JSON.stringify({ agents: [123, null], scopes: {} }),
    'utf8'
  );
  const merged = await initBox({
    configPath: badAgentsConfig,
    roots: [],
    home: dir,
    tolerant: true,
    merge: true,
  });
  const onDisk = JSON.parse(readFileSync(badAgentsConfig, 'utf8'));
  assert.deepEqual(merged.agents, ['box']);
  assert.deepEqual(onDisk.agents, ['box']);

  // 4. Inherited Object.prototype.output, grokHome, and scopes must not leak into --merge.
  const partialConfig = path.join(dir, 'partial.json');
  writeFileSync(partialConfig, JSON.stringify({}), 'utf8');
  Object.defineProperty(Object.prototype, 'output', {
    value: '/polluted/output',
    writable: true,
    configurable: true,
  });
  Object.defineProperty(Object.prototype, 'grokHome', {
    value: '/polluted/grok-home',
    writable: true,
    configurable: true,
  });
  Object.defineProperty(Object.prototype, 'scopes', {
    value: { files: { roots: ['/polluted/root'] } },
    writable: true,
    configurable: true,
  });
  try {
    const res = await initBox({
      configPath: partialConfig,
      roots: [],
      home: dir,
      tolerant: true,
      merge: true,
    });
    assert.notEqual(res.output, '/polluted/output');
    const written = JSON.parse(readFileSync(partialConfig, 'utf8'));
    assert.equal(Object.hasOwn(written, 'output'), true);
    assert.notEqual(written.output, '/polluted/output');
    assert.notEqual(written.grokHome, '/polluted/grok-home');
    assert.equal(written.scopes.files.roots.includes('/polluted/root'), false);
    assert.equal(
      written.scopes.memory.roots.some((r) => r.includes('polluted')),
      false
    );
  } finally {
    delete Object.prototype.output;
    delete Object.prototype.grokHome;
    delete Object.prototype.scopes;
  }
});
