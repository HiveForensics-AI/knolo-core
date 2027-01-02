import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npmPackages = [
  {
    name: '@knolo/core',
    directory: 'core',
    expected: [
      'README.md',
      'dist/index.js',
      'dist/index.d.ts',
      'dist/node.js',
      'dist/node.d.ts',
    ],
  },
  {
    name: '@knolo/cli',
    directory: 'cli',
    expected: ['README.md', 'bin/knolo.mjs'],
  },
  {
    name: '@knolo/exchange',
    directory: 'exchange',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: '@knolo/langchain',
    directory: 'langchain',
    expected: ['README.md', 'src/index.js'],
  },
  {
    name: '@knolo/llamaindex',
    directory: 'llamaindex',
    expected: ['README.md', 'src/index.js'],
  },
  {
    name: '@knolo/semantic-ollama',
    directory: 'semantic-ollama',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: 'create-knolo-app',
    directory: 'create-knolo-app',
    expected: ['README.md', 'bin/index.mjs', 'template/package.json'],
  },
  {
    name: '@knolo/reflex',
    directory: 'reflex',
    expected: [
      'README.md',
      'dist/index.js',
      'dist/index.d.ts',
      'bin/reflex.mjs',
    ],
  },
  {
    name: '@knolo/tools',
    directory: 'knolo-tools',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: '@knolo/mcp',
    directory: 'mcp',
    expected: [
      'README.md',
      'dist/index.js',
      'dist/index.d.ts',
      'bin/knolo-mcp.mjs',
      'server.json',
      'llms-install.md',
    ],
  },
  {
    name: '@knolo/ai-sdk',
    directory: 'ai-sdk',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: '@knolo/mastra',
    directory: 'mastra',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: '@knolo/runlog',
    directory: 'runlog',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: '@knolo/openai-agents',
    directory: 'openai-agents',
    expected: ['README.md', 'dist/index.js', 'dist/index.d.ts'],
  },
  {
    name: 'n8n-nodes-knolo',
    directory: 'n8n-nodes-knolo',
    expected: [
      'README.md',
      'dist/nodes/Knolo/Knolo.node.js',
      'dist/nodes/Knolo/Knolo.node.d.ts',
    ],
  },
];

const rustPackages = [
  {
    manifest: 'packages/core-rust/Cargo.toml',
    expected: ['Cargo.toml', 'README.md', 'src/lib.rs'],
  },
  {
    manifest: 'packages/icp-canister/Cargo.toml',
    expected: ['Cargo.toml', 'README.md', 'knolo_icp.did', 'src/lib.rs'],
  },
];

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export function hasForbiddenV6Files(files) {
  let keys;
  try {
    if (!Array.isArray(files)) return false;
    keys = Object.keys(files);
  } catch {
    return true;
  }
  for (const key of keys) {
    let entry;
    try {
      entry = files[key];
    } catch {
      return true;
    }
    if (typeof entry !== 'string') continue;
    const normalized = entry
      .trim()
      .replaceAll('\\', '/')
      .replace(/^(\.\/)+/u, '')
      .replace(/^\/+/u, '')
      .replace(/\/+$/u, '');
    if (
      normalized === 'docs' ||
      normalized === 'docs/v6' ||
      normalized.startsWith('docs/v6/')
    ) {
      return true;
    }
  }
  return false;
}

export function checkNpmPackage({ name, directory, expected }, rootDir = root) {
  const packageRoot = path.join(rootDir, 'packages', directory);
  const manifest = JSON.parse(
    utf8Decoder.decode(readFileSync(path.join(packageRoot, 'package.json')))
  );
  let isObject = false;
  try {
    isObject =
      manifest !== null &&
      typeof manifest === 'object' &&
      !Array.isArray(manifest);
  } catch {
    isObject = false;
  }
  assert.equal(
    isObject,
    true,
    `${name}: package.json must contain a JSON object.`
  );
  assert.equal(
    manifest.name,
    name,
    `${name}: package manifest name mismatch (${manifest.name}).`
  );
  assert.equal(
    manifest.private === true || manifest.private === 'true',
    false,
    `${name}: package must be publishable.`
  );
  for (const filePath of expected) {
    assert.equal(
      existsSync(path.join(packageRoot, filePath)),
      true,
      `${name}: publication is missing ${filePath}.`
    );
  }
  assert.equal(
    hasForbiddenV6Files(manifest.files ?? []),
    false,
    `${name}: local V6 materials must not be published.`
  );
  console.log(`Package publication source check passed: ${name}.`);
}

export function checkRustPackage({ manifest, expected }, rootDir = root) {
  const packageRoot = path.dirname(path.join(rootDir, manifest));
  for (const filePath of expected) {
    assert.equal(
      existsSync(path.join(packageRoot, filePath)),
      true,
      `${manifest}: publication is missing ${filePath}.`
    );
  }
  console.log(`Crate publication source check passed: ${manifest}.`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  for (const packageInfo of npmPackages) {
    checkNpmPackage(packageInfo);
  }

  for (const packageInfo of rustPackages) checkRustPackage(packageInfo);

  console.log('Package publication checks passed.');
}
