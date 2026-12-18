import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

import {
  KNOLO_MCP_TEXT_MATCHER_REQUIREMENT,
  assertTextMatcherSupported,
  knoloPluginConfig,
  parseKnoloMcpConfig,
} from '../dist/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoModules = path.resolve(here, '..', '..', '..', 'node_modules');

function config(extra = {}) {
  const root = path.join(os.tmpdir(), 'knolo-mcp-matcher');
  return {
    agentId: 'box',
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'skills',
        path: path.join(root, 'skills.v5'),
        sha256: 'ab'.repeat(32),
        stateRoot: 'sha256-' + 'cd'.repeat(32),
        policyPath: path.join(root, 'policy.json'),
        agents: ['box'],
        principal: 'box:reader',
      },
    ],
    ...extra,
  };
}

test('knolo-mcp.json textMatcher is optional and passed to @knolo/tools', () => {
  assert.equal(
    'textMatcher' in knoloPluginConfig(parseKnoloMcpConfig(config())),
    false
  );
  for (const textMatcher of ['legacy-v1', 'unicode-nfkc-v2']) {
    const plugin = knoloPluginConfig(
      parseKnoloMcpConfig(config({ textMatcher }))
    );
    assert.equal(plugin.textMatcher, textMatcher);
  }
  for (const textMatcher of ['unicode-nfkc-v3', 'NFKC', null, 2]) {
    assert.throws(
      () => parseKnoloMcpConfig(config({ textMatcher })),
      undefined,
      String(textMatcher)
    );
  }
});

// Installs this @knolo/mcp build next to an @knolo/tools that lacks
// KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2, as older @knolo/tools releases do
// (@knolo/mcp depends on @knolo/tools ^0.2.2). Every other package links to
// the workspace install.
async function mcpWithOldTools() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-skew-'));
  const modules = path.join(root, 'node_modules');
  const scope = path.join(modules, '@knolo');
  await mkdir(scope, { recursive: true });
  for (const entry of await readdir(repoModules)) {
    if (entry === '@knolo' || entry === '.bin') continue;
    await symlink(
      path.join(repoModules, entry),
      path.join(modules, entry),
      'junction'
    );
  }
  for (const entry of await readdir(path.join(repoModules, '@knolo'))) {
    if (entry === 'tools' || entry === 'mcp') continue;
    await symlink(
      path.join(repoModules, '@knolo', entry),
      path.join(scope, entry),
      'junction'
    );
  }
  const mcpDir = path.join(scope, 'mcp');
  for (const part of ['dist', 'bin', 'package.json'])
    await cp(path.join(here, '..', part), path.join(mcpDir, part), {
      recursive: true,
    });
  const realTools = await import('@knolo/tools');
  const names = Object.keys(realTools).filter(
    (name) => name !== 'KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2'
  );
  const toolsDir = path.join(scope, 'tools');
  await mkdir(toolsDir);
  await writeFile(
    path.join(toolsDir, 'package.json'),
    JSON.stringify({
      name: '@knolo/tools',
      version: '0.0.0-legacy',
      type: 'module',
      exports: { '.': './index.js' },
    })
  );
  await writeFile(
    path.join(toolsDir, 'index.js'),
    'export { ' +
      names.join(', ') +
      ' } from ' +
      JSON.stringify(import.meta.resolve('@knolo/tools')) +
      ';\n'
  );
  return { root, mcpDir };
}

test('knolo-mcp refuses to start with unicode-nfkc-v2 on an @knolo/tools without the support flag', async () => {
  const { root, mcpDir } = await mcpWithOldTools();
  try {
    const run = async (extra) => {
      const configPath = path.join(root, 'knolo-mcp.json');
      await writeFile(configPath, JSON.stringify(config(extra)));
      return spawnSync(
        process.execPath,
        [path.join(mcpDir, 'bin', 'knolo-mcp.mjs'), '--config', configPath],
        { encoding: 'utf8', input: '', timeout: 30_000 }
      );
    };
    const refused = await run({ textMatcher: 'unicode-nfkc-v2' });
    assert.equal(refused.status, 1, refused.stderr);
    assert.match(
      refused.stderr,
      /knolo-mcp: IMAGE_INVALID: knolo-mcp\.json textMatcher 'unicode-nfkc-v2' requires an @knolo\/tools release that exports KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2/
    );
    assert.equal(refused.stdout, '');
    // Without textMatcher the same install gets past the check and fails
    // later, on the missing image, as before.
    const legacy = await run({});
    assert.equal(legacy.status, 1);
    assert.doesNotMatch(legacy.stderr, /textMatcher/);
    assert.match(legacy.stderr, /IMAGE_UNAVAILABLE|IMAGE_INVALID/);
    const check = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        'const c = await import(' +
          JSON.stringify(
            pathToFileURL(path.join(mcpDir, 'dist', 'config.js')).href
          ) +
          '); const tools = await import("@knolo/tools");' +
          'console.log(JSON.stringify({ flag: tools.KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2 ?? null, legacy: c.parseKnoloMcpConfig(' +
          JSON.stringify(config({ textMatcher: 'legacy-v1' })) +
          ').textMatcher }));',
      ],
      { cwd: mcpDir, encoding: 'utf8' }
    );
    assert.equal(check.status, 0, check.stderr);
    assert.deepEqual(JSON.parse(check.stdout), {
      flag: null,
      legacy: 'legacy-v1',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('assertTextMatcherSupported needs the flag to be exactly true', () => {
  assert.doesNotThrow(() =>
    assertTextMatcherSupported('unicode-nfkc-v2', {
      KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2: true,
    })
  );
  for (const flag of [false, undefined, 'true', 1]) {
    assert.throws(
      () =>
        assertTextMatcherSupported('unicode-nfkc-v2', {
          KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2: flag,
        }),
      (error) => error.message === KNOLO_MCP_TEXT_MATCHER_REQUIREMENT,
      String(flag)
    );
  }
  for (const textMatcher of [undefined, 'legacy-v1'])
    assert.doesNotThrow(() => assertTextMatcherSupported(textMatcher, {}));
});
