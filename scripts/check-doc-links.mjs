import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseMarkdownReferenceLinks } from './markdown-reference-links.mjs';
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

function headingSlugs(markdown) {
  const slugs = new Set();
  const counts = new Map();
  const headings = [];
  const headingPattern = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm;
  for (const match of markdown.matchAll(headingPattern)) {
    headings.push({ index: match.index, text: match[1] });
  }

  const lines = markdown.split(/\r?\n/);
  const offsets = [];
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }

  // Setext underlines turn the preceding paragraph into a heading. Ignore
  // underlines in fenced code and block structures, where they are not headings.
  let fence = null;
  const outsideFences = lines.map((line) => {
    const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.character &&
        fenceMatch[1].length >= fence.length &&
        line.trim() === fenceMatch[1]
      )
        fence = null;
      return false;
    }
    if (fenceMatch) {
      fence = { character: fenceMatch[1][0], length: fenceMatch[1].length };
      return false;
    }
    return true;
  });

  for (let index = 1; index < lines.length; index++) {
    if (!outsideFences[index] || !/^ {0,3}(?:=+|-+)[ \t]*$/.test(lines[index]))
      continue;

    let start = index - 1;
    if (!outsideFences[start] || !lines[start].trim()) continue;
    while (start > 0 && outsideFences[start - 1] && lines[start - 1].trim()) {
      start--;
    }
    const paragraph = lines.slice(start, index);
    if (
      paragraph.some(
        (line) =>
          /^(?: {4,}|\t)/.test(line) ||
          /^ {0,3}(?:#{1,6}\s|>|(?:[-+*]|\d+[.)])\s|\*\*\*|___)/.test(line)
      )
    )
      continue;
    headings.push({
      index: offsets[start],
      text: paragraph.map((line) => line.trim()).join(' '),
    });
  }

  headings.sort((left, right) => left.index - right.index);
  for (const { text: rawHeading } of headings) {
    const heading = rawHeading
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
  const markdown = readFileSync(filename, 'utf8');
  const sourceRelative = path.relative(root, filename);
  const sourceSlugs = headingSlugs(markdown);

  const targets = [];
  for (const match of markdown.matchAll(linkPattern)) {
    if (match[1] === '!') continue;
    const rawTarget = match[2].startsWith('<')
      ? match[2].slice(1, -1)
      : match[2];
    targets.push(rawTarget);
  }

  const references = parseMarkdownReferenceLinks(markdown);
  for (const missing of references.missing) {
    failures.push(
      `${sourceRelative}: missing reference definition [${missing.label}][${missing.reference}]`
    );
  }
  targets.push(...references.links.map(({ target }) => target));

  for (const rawTarget of targets) {
    if (isExternalTarget(rawTarget)) continue;

    const [rawPath, rawFragment] = rawTarget.split('#', 2);
    let fragment = null;
    let targetPath = '';
    try {
      fragment = rawFragment ? decodeURIComponent(rawFragment) : null;
      targetPath = decodeURIComponent(rawPath);
    } catch {
      failures.push(
        `${sourceRelative}: malformed percent-encoding in ${rawTarget}`
      );
      continue;
    }
    const resolved = targetPath
      ? path.resolve(path.dirname(filename), targetPath)
      : filename;

    if (!existsSync(resolved)) {
      failures.push(`${sourceRelative}: missing target ${rawTarget}`);
      continue;
    }

    if (!fragment || !/\.mdx?$/i.test(resolved)) continue;
    const targetMarkdown =
      resolved === filename ? markdown : readFileSync(resolved, 'utf8');
    const targetSlugs =
      resolved === filename ? sourceSlugs : headingSlugs(targetMarkdown);
    if (!targetSlugs.has(fragment.toLowerCase())) {
      failures.push(`${sourceRelative}: missing anchor ${rawTarget}`);
    }
  }
}

assert.deepEqual(failures, [], failures.join('\n'));
console.log(
  `Documentation link audit passed for ${markdownFiles.length} Markdown files.`
);
