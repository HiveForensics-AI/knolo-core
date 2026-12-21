import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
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

function normalizeFilesEntry(entry) {
  let normalized = entry.replace(/\\/gu, '/').trim();
  while (normalized.startsWith('./')) normalized = normalized.slice(2);
  while (normalized.startsWith('/')) normalized = normalized.slice(1);
  while (normalized.endsWith('/') && normalized.length > 1)
    normalized = normalized.slice(0, -1);
  return normalized;
}

export function hasBlockedV6FilesEntry(files) {
  if (!Array.isArray(files)) return true;
  return files.some((entry) => {
    if (typeof entry !== 'string') return true;
    const raw = entry.trim();
    if (raw.startsWith('!')) return false;
    const normalized = normalizeFilesEntry(raw);
    return (
      normalized === '*' ||
      normalized === '**' ||
      normalized === '.' ||
      normalized === 'docs' ||
      normalized === 'docs/*' ||
      normalized === 'docs/**' ||
      normalized === 'docs/v6' ||
      normalized.startsWith('docs/v6/')
    );
  });
}

function isRegularFile(fullPath) {
  return existsSync(fullPath) && statSync(fullPath).isFile();
}

export function checkNpmPackage(
  { name, directory, expected },
  repoRoot = root
) {
  const packageRoot = path.join(repoRoot, 'packages', directory);
  const manifest = JSON.parse(
    readFileSync(path.join(packageRoot, 'package.json'), 'utf8')
  );
  assert.equal(
    manifest.name,
    name,
    `${name}: package.json name does not match expected package name.`
  );
  assert.equal(
    manifest.private === undefined || manifest.private === false,
    true,
    `${name}: package must be publishable.`
  );
  assert.equal(
    Array.isArray(manifest.files) &&
      manifest.files.length > 0 &&
      manifest.files.every(
        (entry) => typeof entry === 'string' && entry.trim().length > 0
      ),
    true,
    `${name}: package.json must declare a non-empty files whitelist.`
  );
  for (const filePath of expected) {
    assert.equal(
      isRegularFile(path.join(packageRoot, filePath)),
      true,
      `${name}: publication is missing file ${filePath}.`
    );
  }
  assert.equal(
    hasBlockedV6FilesEntry(manifest.files),
    false,
    `${name}: local V6 materials must not be published.`
  );
  console.log(`Package publication source check passed: ${name}.`);
}

export function checkRustPackage({ manifest, expected }, repoRoot = root) {
  const packageRoot = path.dirname(path.join(repoRoot, manifest));
  for (const filePath of expected) {
    assert.equal(
      isRegularFile(path.join(packageRoot, filePath)),
      true,
      `${manifest}: publication is missing file ${filePath}.`
    );
  }
  console.log(`Crate publication source check passed: ${manifest}.`);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length > 0) {
    throw new Error(`Unexpected argument: ${args[0]}`);
  }
  for (const packageInfo of npmPackages) {
    checkNpmPackage(packageInfo);
  }
  for (const packageInfo of rustPackages) checkRustPackage(packageInfo);
  console.log('Package publication checks passed.');
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
