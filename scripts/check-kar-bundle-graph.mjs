/**
 * Walk the built ESM graph for the root entry and the public KAR entry.
 * Fail if a reachable file imports a Node builtin.
 */
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'Usage: node scripts/check-kar-bundle-graph.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultDist = path.join(root, 'packages/core/dist');
const BUILTIN_SET = new Set(
  builtinModules.flatMap((name) =>
    name.startsWith('node:') ? [name, name.slice(5)] : [name, `node:${name}`]
  )
);

const IMPORT_SPECIFIER =
  /(?:^|[^\w$])(?:(?:import|export)\s+(?:[^'"]*?\s+from\s+)?|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g;

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function isNodeBuiltin(specifier) {
  if (specifier.startsWith('node:')) return true;
  if (BUILTIN_SET.has(specifier)) return true;
  const base = specifier.split('/')[0];
  return BUILTIN_SET.has(base);
}

function walk(entry, dist, seen = new Set()) {
  const absolute = path.resolve(entry);
  if (seen.has(absolute)) return [];
  seen.add(absolute);
  const text = stripComments(readFileSync(absolute, 'utf8'));
  const hits = [];
  for (const match of text.matchAll(IMPORT_SPECIFIER)) {
    const spec = match[1];
    if (isNodeBuiltin(spec)) {
      hits.push(`${path.relative(dist, absolute)} -> ${spec}`);
    } else if (spec.startsWith('.')) {
      let next = path.resolve(path.dirname(absolute), spec);
      if (!/\.[cm]?js$/.test(next)) next += '.js';
      hits.push(...walk(next, dist, seen));
    }
  }
  return hits;
}

export function checkKarBundleGraph(dist = defaultDist) {
  const roots = ['index.js', 'kar/index.js', 'kar/authoring/index.js'].map(
    (name) => path.join(dist, name)
  );
  const seen = new Set();
  return roots.flatMap((entry) => walk(entry, dist, seen));
}

function main() {
  if (process.argv.slice(2).length > 0) {
    console.error(USAGE);
    process.exit(1);
  }
  const hits = checkKarBundleGraph(defaultDist);
  if (hits.length > 0) {
    console.error(hits.join('\n'));
    process.exit(1);
  }
  const rootText = stripComments(
    readFileSync(path.join(defaultDist, 'index.js'), 'utf8')
  );
  if (
    rootText.includes('experimental/kar') ||
    rootText.includes('/kar/index')
  ) {
    console.error('Root bundle references KAR.');
    process.exit(1);
  }
  console.log('KAR bundle graph has no Node builtin imports.');
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
