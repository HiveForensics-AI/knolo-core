const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/u;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const FRONT_MATTER = /^---\r?\n.*?\n---[ \t]*(?:\r?\n|$)/su;

/**
 * Turns each Markdown file of a source with "split": "headings" into one
 * document per section. The other documents stay as they are.
 */
export function splitDocuments(docs, sources) {
  const split = new Set(
    sources.filter((s) => s.split === 'headings').map((s) => s.name)
  );
  return docs.flatMap((doc) =>
    split.has(doc.namespace) && /\.md$/iu.test(doc.id)
      ? splitAtHeadings(doc.text).map(({ text, titles, anchor }) => ({
          ...doc,
          id: anchor ? `${doc.id}#${anchor}` : doc.id,
          heading: titles.join(' > ') || doc.heading,
          text,
        }))
      : [doc]
  );
}

/** No text is lost: the sections put together are the text of the file. */
export function splitAtHeadings(markdown) {
  const front = FRONT_MATTER.exec(markdown)?.[0] ?? '';
  const sections = [];
  const anchors = new Map();
  let section = { text: front, titles: [], anchor: '', hasBody: false };
  let titles = [];
  let fence = '';
  for (const line of markdown.slice(front.length).split(/(?<=\n)/u)) {
    const heading = fence ? null : HEADING.exec(line.trimEnd());
    fence = fenceAfter(line.trimEnd(), fence);
    if (!heading) {
      section.text += line;
      section.hasBody ||= line.trim() !== '';
      continue;
    }
    const title = plainText(heading[2] ?? '');
    titles = [...titles.slice(0, heading[1].length - 1), title];
    // A heading directly under another one stays in the same section.
    const before = section.hasBody ? '' : section.text;
    if (section.hasBody) sections.push(section);
    section = {
      text: before + line,
      titles: titles.filter(Boolean),
      anchor: anchorOf(title, anchors),
      hasBody: false,
    };
  }
  if (section.hasBody || sections.length === 0) sections.push(section);
  else sections.at(-1).text += section.text;
  return sections;
}

/** The marker of the code block that is open after this line, or ''. */
function fenceAfter(line, open) {
  const [, marker, rest] = FENCE.exec(line) ?? [];
  if (!marker) return open;
  if (open) return marker.startsWith(open) && !rest ? '' : open;
  return marker[0] === '`' && rest.includes('`') ? '' : marker;
}

function plainText(title) {
  return title
    .replace(/(?:^|[ \t])#+$/u, '')
    .replace(/!?\[([^\][]*)\]\([^()]*\)/gu, '$1')
    .replace(/[`*]/gu, '')
    .trim();
}

/** The anchor that GitHub gives to the heading. */
function anchorOf(title, anchors) {
  const anchor = title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/gu, '-');
  const count = anchors.get(anchor) ?? 0;
  anchors.set(anchor, count + 1);
  return count ? `${anchor}-${count}` : anchor;
}
