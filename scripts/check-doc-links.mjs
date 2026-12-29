import assert from 'node:assert/strict';
import {
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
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

function collectMarkdownFiles(rootDir, directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const relativeDirectory = path
      .relative(rootDir, path.join(directory, entry.name))
      .replaceAll('\\', '/');
    if (
      entry.isDirectory() &&
      (relativeDirectory === 'docs/v6' || relativeDirectory === 'docs/v5.5')
    ) {
      continue;
    }

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(rootDir, fullPath));
    } else if (entry.isFile() && /\.mdx?$/i.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

export function headingSlugs(markdown) {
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

function isInsideRoot(rootDir, candidatePath) {
  const rel = path.relative(rootDir, candidatePath);
  if (rel === '') return true;
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return false;
  }
  return true;
}

function findDirectoryReadme(dirPath) {
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const preferred of ['README.md', 'readme.md']) {
    const found = entries.find(
      (entry) => entry.isFile() && entry.name === preferred
    );
    if (found) return path.join(dirPath, found.name);
  }
  const anyReadme = entries.find(
    (entry) => entry.isFile() && /^readme\.mdx?$/i.test(entry.name)
  );
  return anyReadme ? path.join(dirPath, anyReadme.name) : null;
}

export function auditDocLinks(rootDir = defaultRoot) {
  if (typeof rootDir !== 'string' || !rootDir.trim()) {
    throw new TypeError('rootDir must be a non-empty string.');
  }
  const resolvedRoot = path.resolve(rootDir);
  const realRoot = realpathSync(resolvedRoot);
  const markdownFiles = collectMarkdownFiles(resolvedRoot, resolvedRoot);
  const failures = [];
  const linkPattern =
    /(!?)\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\)/g;

  for (const filename of markdownFiles) {
    const markdown = readFileSync(filename, 'utf8');
    const sourceRelative = path.relative(resolvedRoot, filename);
    const sourceSlugs = headingSlugs(markdown);

    for (const match of markdown.matchAll(linkPattern)) {
      if (match[1] === '!') continue;
      const rawTarget = match[2].startsWith('<')
        ? match[2].slice(1, -1)
        : match[2];
      if (isExternalTarget(rawTarget)) continue;

      const hashIndex = rawTarget.indexOf('#');
      const rawBeforeHash =
        hashIndex >= 0 ? rawTarget.slice(0, hashIndex) : rawTarget;
      const rawFragment = hashIndex >= 0 ? rawTarget.slice(hashIndex + 1) : '';
      const queryIndex = rawBeforeHash.indexOf('?');
      const rawPath =
        queryIndex >= 0 ? rawBeforeHash.slice(0, queryIndex) : rawBeforeHash;

      let fragment = null;
      let targetPath = '';
      try {
        fragment = rawFragment ? decodeURIComponent(rawFragment) : null;
        targetPath = rawPath ? decodeURIComponent(rawPath) : '';
      } catch {
        failures.push(
          `${sourceRelative}: malformed percent-encoding ${rawTarget}`
        );
        continue;
      }

      const resolved = targetPath
        ? path.resolve(path.dirname(filename), targetPath)
        : filename;

      if (!isInsideRoot(resolvedRoot, resolved)) {
        failures.push(
          `${sourceRelative}: target escapes repository root ${rawTarget}`
        );
        continue;
      }

      if (!existsSync(resolved)) {
        failures.push(`${sourceRelative}: missing target ${rawTarget}`);
        continue;
      }

      let realResolved;
      try {
        realResolved = realpathSync(resolved);
      } catch {
        failures.push(`${sourceRelative}: unreadable target ${rawTarget}`);
        continue;
      }
      if (!isInsideRoot(realRoot, realResolved)) {
        failures.push(
          `${sourceRelative}: symlink target escapes repository root ${rawTarget}`
        );
        continue;
      }

      if (!fragment) continue;

      let anchorFile = null;
      const stats = statSync(resolved);
      if (stats.isDirectory()) {
        anchorFile = findDirectoryReadme(resolved);
        if (!anchorFile) {
          failures.push(
            `${sourceRelative}: missing directory README for anchor ${rawTarget}`
          );
          continue;
        }
      } else if (/\.mdx?$/i.test(resolved)) {
        anchorFile = resolved;
      } else {
        continue;
      }

      const targetMarkdown =
        anchorFile === filename ? markdown : readFileSync(anchorFile, 'utf8');
      const targetSlugs =
        anchorFile === filename ? sourceSlugs : headingSlugs(targetMarkdown);
      if (!targetSlugs.has(fragment.toLowerCase())) {
        failures.push(`${sourceRelative}: missing anchor ${rawTarget}`);
      }
    }
  }

  return { markdownCount: markdownFiles.length, failures };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const { markdownCount, failures } = auditDocLinks(defaultRoot);
  assert.deepEqual(failures, [], failures.join('\n'));
  console.log(
    `Documentation link audit passed for ${markdownCount} Markdown files.`
  );
}
