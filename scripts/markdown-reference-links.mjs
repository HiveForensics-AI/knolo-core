function normalizeReferenceLabel(label) {
  return label.trim().replace(/[\t ]+/g, ' ').toLowerCase();
}

/**
 * Resolve full and collapsed Markdown reference links in one document.
 * Shortcut links are intentionally left alone because bracketed prose is
 * otherwise ambiguous; an explicit reference syntax is always unambiguous.
 */
export function parseMarkdownReferenceLinks(markdown) {
  // These bracket pairs describe binary layouts and code syntax, not links.
  // Mask code while preserving line breaks so reference definitions stay
  // line-anchored and examples in fences cannot create false diagnostics.
  let inFence = null;
  const withoutFences = markdown
    .split(/\r?\n/)
    .map((line) => {
      const fence = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (!inFence && fence) {
        inFence = { marker: fence[1][0], length: fence[1].length };
        return '';
      }
      if (
        inFence &&
        new RegExp(`^ {0,3}${inFence.marker}{${inFence.length},}\\s*$`).test(line)
      ) {
        inFence = null;
        return '';
      }
      return inFence ? '' : line;
    })
    .join('\n');
  const text = withoutFences.replace(/(`+)([^`\n]*?)\1/g, '');
  const definitions = new Map();
  const definitionPattern =
    /^ {0,3}\[([^\]\n]+)\]:[\t ]*(<[^>]+>|\S+)(?:[\t ]+(?:"[^"]*"|'[^']*'|\([^)]*\)))?[\t ]*$/gm;
  for (const match of text.matchAll(definitionPattern)) {
    const label = normalizeReferenceLabel(match[1]);
    if (!definitions.has(label)) {
      const rawTarget = match[2].startsWith('<')
        ? match[2].slice(1, -1)
        : match[2];
      definitions.set(label, rawTarget);
    }
  }

  const links = [];
  const missing = [];
  const linkPattern = /\[([^\]\n]+)\]\[([^\]\n]*)\]/g;
  for (const match of text.matchAll(linkPattern)) {
    if (match.index > 0 && text[match.index - 1] === '!') continue;
    const label = match[2] || match[1];
    const normalizedLabel = normalizeReferenceLabel(label);
    if (!definitions.has(normalizedLabel)) {
      missing.push({ label: match[1], reference: label });
      continue;
    }
    links.push({ label: match[1], reference: label, target: definitions.get(normalizedLabel) });
  }

  return { links, missing };
}
