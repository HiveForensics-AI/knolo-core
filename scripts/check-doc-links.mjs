import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignoredDirectories = new Set([
  '.git',
  '.next',
  '.nuxt',
  '.pytest_cache',
  '.venv',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'target',
]);

function collectMarkdownFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const relativeDirectory = path.relative(
      root,
      path.join(directory, entry.name)
    );
    if (
      entry.isDirectory() &&
      (relativeDirectory === 'docs/v6' || relativeDirectory === 'docs/v5.5')
    )
      continue;

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectMarkdownFiles(fullPath));
    else if (entry.isFile() && /\.mdx?$/i.test(entry.name))
      files.push(fullPath);
  }
  return files;
}

// Fenced examples contain literal links and headings. Keep line breaks so
// prose on either side of an example stays on separate lines.
function readMarkdown(filename) {
  let fence = '';
  return readFileSync(filename, 'utf8').replace(/^[^\r\n]+/gm, (line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && /^[ \t]*$/.test(marker[2]))
        fence = '';
      return '';
    }
    if (!marker) return line;
    // A backtick fence cannot have a backtick in its info string.
    if (marker[1][0] === '`' && marker[2].includes('`')) return line;
    fence = marker[1];
    return '';
  });
}

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  const headingPattern = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm;
  for (const match of markdown.matchAll(headingPattern)) {
    const heading = match[1]
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .trim()
      // GitHub keeps adjacent spaces as separate hyphens after removing punctuation:
      // 'Querying & Results' becomes 'querying--results'.
      .replace(/\s/g, '-');
    if (!heading) continue;
    const count = counts.get(heading) ?? 0;
    counts.set(heading, count + 1);
    slugs.add(count === 0 ? heading : `${heading}-${count}`);
  }
  return slugs;
}

function isExternalTarget(target) {
  // A #fragment is an internal heading link, not an external URL.
  // Skipping it hides broken links in the same Markdown document.
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target);
}

const markdownFiles = collectMarkdownFiles(root);
const failures = [];
const linkPattern =
  /(!?)\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\)/g;

for (const filename of markdownFiles) {
  const markdown = readMarkdown(filename);
  const sourceRelative = path.relative(root, filename);
  const sourceSlugs = headingSlugs(markdown);

  for (const match of markdown.matchAll(linkPattern)) {
    if (match[1] === '!') continue;
    const rawTarget = match[2].startsWith('<')
      ? match[2].slice(1, -1)
      : match[2];
    if (isExternalTarget(rawTarget)) continue;

    const [rawPath, rawFragment] = rawTarget.split('#', 2);
    const fragment = rawFragment ? decodeURIComponent(rawFragment) : null;
    const targetPath = decodeURIComponent(rawPath);
    const resolved = targetPath
      ? path.resolve(path.dirname(filename), targetPath)
      : filename;

    if (!existsSync(resolved)) {
      failures.push(`${sourceRelative}: missing target ${rawTarget}`);
      continue;
    }

    if (!fragment || !/\.mdx?$/i.test(resolved)) continue;
    const targetMarkdown =
      resolved === filename ? markdown : readMarkdown(resolved);
    const targetSlugs =
      resolved === filename ? sourceSlugs : headingSlugs(targetMarkdown);
    assert.equal(
      targetSlugs.has(fragment.toLowerCase()),
      true,
      `${sourceRelative}: missing anchor ${rawTarget}`
    );
  }
}

assert.deepEqual(failures, [], failures.join('\n'));
console.log(
  `Documentation link audit passed for ${markdownFiles.length} Markdown files.`
);
