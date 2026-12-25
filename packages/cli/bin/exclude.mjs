/**
 * Checks the "exclude" list of a source. Returns a message about the first
 * problem, or undefined. `where` names the list in that message.
 */
export function excludeProblem(patterns, where) {
  if (!isList(patterns)) return `${where} must be a list of patterns.`;
  for (const [index, pattern] of patterns.entries()) {
    if (typeof pattern !== 'string' || !/[^/]/u.test(pattern))
      return `${where}[${index}] must be a pattern such as "drafts/" or "*.json".`;
    if (pattern.startsWith('!'))
      return `"${pattern}" in ${where} cannot start with "!". Files cannot be added back.`;
    if (pattern.includes('\\'))
      return `"${pattern}" in ${where} has a "\\". Please use "/" between folders.`;
  }
  return undefined;
}

// A value that cannot be inspected, such as a revoked Proxy, is not a list.
function isList(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/**
 * Compiles patterns that follow the rules of .gitignore, without "!", "\" and
 * [sets]. `excludes` takes a path relative to the source, with "/" between
 * folders. `unused` gives the patterns that have not excluded anything.
 */
export function createExclude(patterns = []) {
  const rules = patterns.map((pattern) => {
    const folderOnly = pattern.endsWith('/');
    const body = pattern.replace(/^\.\//u, '/').replace(/\/$/u, '');
    // A pattern without a slash matches a name at any depth.
    const anywhere = !body.includes('/');
    const regexp = new RegExp(
      `^${anywhere ? '(?:.*/)?' : ''}${globSource(body.replace(/^\//u, ''))}$`,
      'su'
    );
    return { pattern, folderOnly, regexp };
  });
  const used = new Set();
  return {
    excludes(relativePath, isFolder) {
      const match = rules.find(
        (rule) =>
          (isFolder || !rule.folderOnly) && rule.regexp.test(relativePath)
      );
      if (match) used.add(match.pattern);
      return match !== undefined;
    },
    unused: () => patterns.filter((pattern) => !used.has(pattern)),
  };
}

function globSource(glob) {
  const names = glob.split('/');
  return names
    .map((name, index) => {
      const last = index === names.length - 1;
      if (name === '**') {
        // "**/**" is the same as "**".
        if (last) return '.+';
        return names[index + 1] === '**' ? '' : '(?:.*/)?';
      }
      return `${nameSource(name)}${last ? '' : '/'}`;
    })
    .join('');
}

function nameSource(name) {
  return name.replace(/\*+|\?|[$()+.[\]^{|}]/gu, (token) => {
    if (token[0] === '*') return '[^/]*';
    return token === '?' ? '[^/]' : `\\${token}`;
  });
}
