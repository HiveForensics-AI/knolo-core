/**
 * Walk the built ESM graph for the root entry and the public KAR entry.
 * Fail if a reachable file imports a Node builtin.
 */
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'packages/core/dist');
const builtins = new Set(builtinModules);

// Every syntactic form that can pull a module into the graph: static
// import/export ... from 'x', side-effect import 'x', dynamic import('x'),
// and require('x'). Matching only `from 'x'` let the other forms smuggle
// Node builtins (and unwalked relative files) past this check.
const specifierPatterns = [
  /\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
  /\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
];

function specifiersOf(text) {
  const specifiers = [];
  for (const pattern of specifierPatterns) {
    for (const match of text.matchAll(pattern)) specifiers.push(match[1]);
  }
  return specifiers;
}

function isNodeBuiltin(specifier) {
  if (specifier.startsWith('node:')) return true;
  // builtinModules lists bare names and known subpaths ('fs/promises');
  // also reject unknown subpaths of a builtin ('fs/anything').
  return builtins.has(specifier) || builtins.has(specifier.split('/')[0]);
}

function walk(entry, seen = new Set()) {
  const absolute = path.resolve(entry);
  if (seen.has(absolute)) return [];
  seen.add(absolute);
  const text = readFileSync(absolute, 'utf8');
  const hits = [];
  for (const specifier of specifiersOf(text)) {
    if (isNodeBuiltin(specifier)) {
      hits.push(`${path.relative(dist, absolute)} -> ${specifier}`);
    } else if (specifier.startsWith('.')) {
      let next = path.resolve(path.dirname(absolute), specifier);
      if (!next.endsWith('.js')) next += '.js';
      hits.push(...walk(next, seen));
    }
  }
  return hits;
}

const roots = ['index.js', 'kar/index.js', 'kar/authoring/index.js'].map((name) => path.join(dist, name));
const hits = roots.flatMap((entry) => walk(entry));
if (hits.length > 0) {
  console.error(hits.join('\n'));
  process.exit(1);
}
const rootText = readFileSync(path.join(dist, 'index.js'), 'utf8');
if (rootText.includes('experimental/kar') || rootText.includes('/kar/index')) {
  console.error('Root bundle references KAR.');
  process.exit(1);
}
console.log('KAR bundle graph has no Node builtin imports.');
