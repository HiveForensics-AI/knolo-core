// Index source, not rendered AsciiDoc. Includes, attributes and macros are
// never evaluated. A locator refers to lines in the file the user supplied.
export function* asciidocSections(text, source, fallbackTitle) {
  let title = fallbackTitle;
  let body = [];
  let start;
  let end;
  let delimiter;

  function section() {
    return {
      id: `${source}#L${start}-L${end}`,
      heading: title,
      text: body.join('\n').trimEnd(),
    };
  }

  for (const [index, line] of text
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .entries()) {
    const marker = line.trimEnd();
    if (delimiter) {
      const comment = delimiter.startsWith('/');
      if (marker === delimiter) delimiter = undefined;
      if (comment) continue;
    } else if (/^\/{4,}$/.test(marker)) {
      delimiter = marker;
      continue;
    } else if (line.startsWith('//')) {
      continue;
    } else if (/^(?:--|([.=+*_-])\1{3,}|[|!,:]={3,})$/.test(marker)) {
      // Titles in listings, examples and tables are part of their contents.
      delimiter = marker;
    } else {
      const match = /^={1,6}[ \t]+(\S.*)$/.exec(marker);
      if (match) {
        if (body.length) yield section();
        title = match[1];
        body = [];
      }
    }
    if (!body.length) {
      if (!marker) continue;
      start = index + 1;
    }
    if (marker) end = index + 1;
    body.push(line);
  }
  if (body.length) yield section();
}
