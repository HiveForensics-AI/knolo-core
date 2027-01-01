#!/usr/bin/env node
// Validates the Knolo MCP entries in the example configs under examples/.
//
// Rules, applied only to entries that launch @knolo/mcp:
//   1. the package must be pinned to an exact version (@knolo/mcp@x.y.z)
//   2. a --config flag must be followed by an absolute path
//   3. --allow-private must never appear in a public example
//
// Usage: node scripts/check-example-configs.mjs [examplesDir] [--strict]
//   --strict also fails when a pin differs from packages/mcp/package.json
// Exit code 1 when any violation is found, so CI can gate on it.
// Exit code 2 when the examples directory, or in --strict mode the workspace
// manifest, cannot be read: the rule is never skipped silently.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ARG = /^@knolo\/mcp(?:@|$)/;
const PINNED = /^@knolo\/mcp@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const TEXT_PIN = /@knolo\/mcp(?!@\d+\.\d+\.\d+)/;
const CONFIG_FILES = ['.json', '.jsonc'];
const TEXT_FILES = ['.yaml', '.yml', '.toml'];
const MAX_BYTES = 512 * 1024;

// A host config may name the launcher as a string command plus an args array
// (mcpServers, Crush, Theia, ...) or as one argv array in command (OpenCode,
// Kilo Code). Both shapes are read here.
export function entryArgv(entry) {
  const argv = [];
  if (typeof entry.command === 'string') argv.push(entry.command);
  else if (Array.isArray(entry.command)) {
    argv.push(...entry.command.filter((arg) => typeof arg === 'string'));
  }
  if (Array.isArray(entry.args)) {
    argv.push(...entry.args.filter((arg) => typeof arg === 'string'));
  } else if (typeof entry.args === 'string') {
    argv.push(...entry.args.split(/\s+/).filter(Boolean));
  }
  return argv;
}

export function knoloEntries(node, found = []) {
  if (Array.isArray(node)) {
    for (const item of node) knoloEntries(item, found);
    return found;
  }
  if (!node || typeof node !== 'object') return found;
  const argv = entryArgv(node);
  if (argv.some((arg) => PACKAGE_ARG.test(arg))) found.push(node);
  for (const value of Object.values(node)) knoloEntries(value, found);
  return found;
}

function isAbsolutePath(value) {
  if (typeof value !== 'string') return false;
  // POSIX absolute, or a Windows drive path so a Windows example is not
  // reported as relative on Linux CI.
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value);
}

function configTarget(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--config') return { present: true, target: argv[index + 1] };
    if (arg.startsWith('--config=')) {
      return { present: true, target: arg.slice('--config='.length) };
    }
  }
  return { present: false, target: undefined };
}

export function checkEntry(entry, expectedVersion = null) {
  const violations = [];
  const argv = entryArgv(entry);
  const pkg = argv.find((arg) => PACKAGE_ARG.test(arg));
  if (!PINNED.test(pkg)) {
    violations.push(
      `unpinned package "${pkg ?? '@knolo/mcp'}", expected @knolo/mcp@x.y.z`
    );
  }
  const config = configTarget(argv);
  if (config.present && !isAbsolutePath(config.target)) {
    violations.push(
      `--config target "${config.target}" must be an absolute path`
    );
  }
  if (
    argv.some(
      (arg) => arg === '--allow-private' || arg.startsWith('--allow-private=')
    )
  ) {
    violations.push('--allow-private must not appear in a public example');
  }
  if (expectedVersion && PINNED.test(pkg) && !pkg.endsWith(`@${expectedVersion}`)) {
    violations.push(
      `pinned ${pkg} does not match the workspace version ${expectedVersion}`
    );
  }
  return violations;
}

export function checkDocument(name, document, expectedVersion = null) {
  const results = [];
  for (const entry of knoloEntries(document)) {
    results.push({ file: name, violations: checkEntry(entry, expectedVersion) });
  }
  return results;
}

// YAML and TOML configs are not parsed here; only the pin is checked, one
// violation per line that names the package without an exact version.
export function checkPinsInText(name, text) {
  const violations = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (TEXT_PIN.test(line)) {
      violations.push(
        `unpinned @knolo/mcp reference on line ${index + 1}, expected @knolo/mcp@x.y.z`
      );
    }
  });
  return { file: name, violations };
}

// JSONC allows // and /* */ comments and trailing commas; neither is valid
// JSON, so strip them before parsing. Strings are left untouched.
export function parseJsonc(text) {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '"') {
      let end = index + 1;
      while (end < text.length && text[end] !== '"') {
        if (text[end] === '\\') end += 1;
        end += 1;
      }
      out += text.slice(index, end + 1);
      index = end + 1;
      continue;
    }
    if (char === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }
    out += char;
    index += 1;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

async function collectFiles(root) {
  const files = [];
  const wanted = (name) =>
    CONFIG_FILES.some((suffix) => name.endsWith(suffix)) ||
    TEXT_FILES.some((suffix) => name.endsWith(suffix));
  const add = async (file) => {
    const info = await stat(file);
    if (info.isFile() && info.size < MAX_BYTES) files.push(file);
  };
  // A root that holds config files directly is treated as one example folder.
  try {
    for (const name of await readdir(root)) {
      if (!wanted(name)) continue;
      await add(path.join(root, name));
    }
  } catch {
    // Fall through to subdirectory scanning.
  }
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    let names = [];
    try {
      names = await readdir(path.join(root, entry.name));
    } catch {
      continue;
    }
    for (const candidate of names) {
      if (!wanted(candidate)) continue;
      try {
        await add(path.join(root, entry.name, candidate));
      } catch {
        // Skip unreadable files.
      }
    }
  }
  return files.sort();
}

// --strict compares every pin against the workspace version. The manifest is
// looked for next to the examples directory first and next to this script
// second, so a custom examples directory still gets a real comparison instead
// of a silently disabled rule.
export async function readWorkspaceVersion(candidates) {
  for (const candidate of candidates) {
    try {
      const pkg = JSON.parse(await readFile(candidate, 'utf8'));
      if (typeof pkg.version === 'string' && pkg.version.length > 0) {
        return { version: pkg.version, file: candidate };
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const args = process.argv.slice(2);
  const positional = args.filter((arg) => !arg.startsWith('--'));
  const examplesDir = positional[0] ?? path.resolve(here, '../examples');
  const strict = args.includes('--strict');
  let files;
  try {
    files = await collectFiles(examplesDir);
  } catch {
    console.error(`Cannot read examples directory: ${examplesDir}`);
    process.exitCode = 2;
    return;
  }
  let expectedVersion = null;
  if (strict) {
    const candidates = [
      ...new Set([
        path.resolve(examplesDir, '../packages/mcp/package.json'),
        path.resolve(here, '../packages/mcp/package.json'),
      ]),
    ];
    const manifest = await readWorkspaceVersion(candidates);
    if (!manifest) {
      console.error(
        `--strict cannot compare pins: no readable packages/mcp/package.json at ${candidates.join(' or ')}`
      );
      process.exitCode = 2;
      return;
    }
    expectedVersion = manifest.version;
  }
  let violations = 0;
  let checked = 0;
  for (const file of files) {
    const name = path.relative(examplesDir, file);
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    if (TEXT_FILES.some((suffix) => file.endsWith(suffix))) {
      const result = checkPinsInText(name, text);
      for (const violation of result.violations) {
        violations += 1;
        console.error(`${result.file}: ${violation}`);
      }
      continue;
    }
    let document;
    try {
      document = JSON.parse(file.endsWith('.jsonc') ? parseJsonc(text) : text);
    } catch {
      violations += 1;
      console.error(`${name}: cannot be parsed as JSON`);
      continue;
    }
    const results = checkDocument(name, document, expectedVersion);
    for (const result of results) {
      checked += 1;
      for (const violation of result.violations) {
        violations += 1;
        console.error(`${result.file}: ${violation}`);
      }
    }
  }
  console.log(
    JSON.stringify({ ok: violations === 0, files: files.length, entries: checked, violations }, null, 2)
  );
  if (violations > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
