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

// Parentheses in an unbracketed destination must balance. An escaped closing
// parenthesis (or one inside <...>) does not end the Markdown link.
function destinationEnd(text, start) {
  const bracketed = text[start] === '<';
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && /[()<>\\]/.test(text[i + 1])) {
      i++;
    } else if (bracketed) {
      if (ch === '>') return i + 1;
      if (ch === '\n' || ch === '\r') return -1;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      if (!depth) return i;
      depth--;
    } else if (/\s/.test(ch)) {
      return depth ? -1 : i;
    }
  }
  return -1;
}

function* inlineLinks(text, imagesOnly = false) {
  const start = imagesOnly ? /!\[([^\]]*)\]\(\s*/g : /\[([^\]]*)\]\(\s*/g;
  const end =
    /(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\)))?\s*\)/y;
  let match;
  while ((match = start.exec(text))) {
    const offset = start.lastIndex;
    const stop = destinationEnd(text, offset);
    if (stop <= offset) continue;
    end.lastIndex = stop;
    if (!end.test(text)) continue;
    const raw = text.slice(offset, stop);
    const target = raw.startsWith('<') ? raw.slice(1, -1) : raw;
    start.lastIndex = end.lastIndex;
    yield {
      index: match.index,
      end: end.lastIndex,
      label: match[1],
      target: target.replace(/\\([()<>\\])/g, '$1'),
    };
  }
}

function stripLinks(text, imagesOnly = false) {
  let label = '';
  let offset = 0;
  for (const link of inlineLinks(text, imagesOnly)) {
    label += text.slice(offset, link.index) + link.label;
    offset = link.end;
  }
  return label + text.slice(offset);
}

function readMarkdown(filename) {
  // Ignore image destinations, but keep the alt text inside linked badges.
  return stripLinks(readFileSync(filename, 'utf8'), true);
}

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  const headingPattern = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm;
  for (const match of markdown.matchAll(headingPattern)) {
    const heading = stripLinks(match[1])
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

for (const filename of markdownFiles) {
  const markdown = readMarkdown(filename);
  const sourceRelative = path.relative(root, filename);
  const sourceSlugs = headingSlugs(markdown);

  for (const { target: rawTarget } of inlineLinks(markdown)) {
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
