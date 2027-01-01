import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { defaultBoxConfig, expandPath, loadBoxConfig } from '../dist/config.js';

test('box config rejects "." and ".." in agentId, env KNOLO_BOX_AGENT_ID, and agents[]', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-cfg-'));
  try {
    for (const bad of ['.', '..']) {
      assert.throws(
        () => defaultBoxConfig({ KNOLO_BOX_AGENT_ID: bad }, dir),
        /not "\." or "\.\."/
      );

      const cfg1 = path.join(dir, 'bad-agent-id.json');
      writeFileSync(cfg1, JSON.stringify({ agentId: bad }), 'utf8');
      await assert.rejects(
        () => loadBoxConfig(cfg1, {}, dir),
        /not "\." or "\.\."/
      );

      const cfg2 = path.join(dir, 'bad-agents.json');
      writeFileSync(cfg2, JSON.stringify({ agents: [bad] }), 'utf8');
      await assert.rejects(
        () => loadBoxConfig(cfg2, {}, dir),
        /not "\." or "\.\."/
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('box config rejects unknown scope names and non-string or blank output/grokHome paths', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-cfg-strict-'));
  try {
    const unknownScope = path.join(dir, 'unknown-scope.json');
    writeFileSync(
      unknownScope,
      JSON.stringify({ scopes: { filess: { roots: [] } } }),
      'utf8'
    );
    await assert.rejects(
      () => loadBoxConfig(unknownScope, {}, dir),
      /Unknown scope "filess"/
    );

    for (const field of ['output', 'grokHome']) {
      for (const bad of [123, null, '', '   ']) {
        const cfg = path.join(dir, `bad-${field}.json`);
        writeFileSync(cfg, JSON.stringify({ [field]: bad }), 'utf8');
        await assert.rejects(
          () => loadBoxConfig(cfg, {}, dir),
          new RegExp(`${field} must be a non-empty path`)
        );
      }
    }

    assert.equal(
      expandPath('~\\docs', dir, path.join(dir, '.grok')),
      path.join(dir, 'docs')
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
