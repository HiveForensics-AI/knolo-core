import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pinnedVersion = JSON.parse(
  readFileSync(path.join(root, 'packages/mcp/package.json'), 'utf8')
).version;

// Executable host configs and client code, not prose. A README may name an old
// release on purpose; a config that a user copies may not.
const executableExtensions = new Set([
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
  '.mjs',
  '.py',
  '.ts',
]);

function walk(relativeDir, out = []) {
  let entries;
  try {
    entries = readdirSync(path.join(root, relativeDir), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const relative = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walk(relative, out);
      continue;
    }
    if (executableExtensions.has(path.extname(entry.name))) out.push(relative);
  }
  return out;
}

const files = [...walk('examples'), ...walk('packages/mcp/listings')];

test('every executable host config pins the published MCP version', () => {
  const offenders = [];
  for (const relative of files) {
    const text = readFileSync(path.join(root, relative), 'utf8');
    const found = text.match(/@knolo\/mcp@\d+\.\d+\.\d+/g) ?? [];
    for (const match of found) {
      const version = match.slice('@knolo/mcp@'.length);
      if (version !== pinnedVersion) offenders.push(`${relative}: ${match}`);
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `pin packages/mcp/package.json (${pinnedVersion}) instead: ${offenders.join(', ')}`
  );
});

test('the pinned version is read from the package, not hardcoded here', () => {
  assert.match(pinnedVersion, /^\d+\.\d+\.\d+$/);
  const self = readFileSync(fileURLToPath(import.meta.url), 'utf8');
  assert.equal(
    self.includes(`@knolo/mcp@${pinnedVersion}`),
    false,
    'this test must not pin a literal version of its own'
  );
});
