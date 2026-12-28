import path from 'node:path';

// AsciiDoc files are indexed as the text a reader sees, so markup such as
// "==", "----" or "link:" does not end up in search results or snippets.
// This is a small reader, not a full AsciiDoc processor: include directives
// are dropped and the included file is indexed on its own when it sits in a
// source folder.

export const ASCIIDOC_EXTENSIONS = new Set(['.adoc', '.asciidoc', '.asc']);

export function isAsciidocPath(filePath) {
  return ASCIIDOC_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

const DELIMITER_LINE =
  /^(?:-{4,}|\.{4,}|={4,}|\*{4,}|_{4,}|\+{4,}|\/{4,}|\|={3,}|,={3,}|:={3,}|!={3,})$/;
const COMMENT_DELIMITER = /^\/{4,}$/;
const DIRECTIVE_LINE = /^(?:include|ifdef|ifndef|ifeval|endif)::.*\[.*\]\s*$/;
const ATTRIBUTE_ENTRY = /^:!?[A-Za-z0-9_][\w-]*!?:(?:\s+(.*))?$/;
const BLOCK_ATTRIBUTE_LINE = /^\[[^\]]*\]$/;
const ANCHOR_LINE = /^\[\[([^,\]]+)(?:,([^\]]*))?\]\]$/;
const BLOCK_TITLE_LINE = /^\.([^\s.].*)$/;
const LIST_MARKER =
  /^\s*(?:\*{1,5}|-{1,5}|\.{1,5}|\d+\.|[a-zA-Z]\.|[ivxIVX]+\)|<?\d*>)\s+/;
const DESCRIPTION_MARKER = /^(\s*.*?)(:{2,4}|;;)\s+/;
const CALLOUT_MARKER = /\s+(?:<\d+>|<#>)\s*$/;
const BREAK_LINE = /^(?:'{3,}|<{3,})$/;
const CONTINUATION_LINE = /^\+$/;

function underlineLevel(line) {
  if (/^={2,}$/.test(line)) return 0;
  if (/^-{2,}$/.test(line)) return 1;
  if (/^~{2,}$/.test(line)) return 2;
  if (/^\^{2,}$/.test(line)) return 3;
  if (/^\+{2,}$/.test(line)) return 4;
  return -1;
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (match, code) => {
      const value = Number(code);
      return value > 0 && value <= 0x10ffff
        ? String.fromCodePoint(value)
        : match;
    })
    .replace(/&amp;/g, '&');
}

function macroText(target, attrs) {
  const label = attrs.trim();
  if (/^image:/i.test(target)) return label;
  const cleanTarget = target
    .replace(/^(?:link|xref|mailto):/i, '')
    .replace(/^#/, '');
  if (!label) return cleanTarget;
  if (!cleanTarget || label === cleanTarget) return label;
  return `${label} (${cleanTarget})`;
}

function asciidocInlineToText(line) {
  let text = line;
  // Escaped formatting marks stay as written, so hide them for a moment.
  text = text.replace(
    /\\([*_\`#^~])/g,
    (_, mark) => `\u0000${mark.charCodeAt(0)}\u0000`
  );
  // Attribute references are kept by name, since the value is often a product name.
  text = text.replace(/\{(\w[\w-]*)\}/g, '$1');
  text = text.replace(/<<([^,>]+)(?:,([^>]*))?>>/g, (_, id, label) =>
    label && label.trim() ? label.trim() : id.trim()
  );
  text = text.replace(
    /(^|[\s(])((?:https?|ftp|mailto|link|xref|image):[^\s\[]+)\[([^\]]*)\]/g,
    (_, lead, target, attrs) => lead + macroText(target, attrs)
  );
  text = text.replace(
    /\b(?:footnote|anchor|kbd|btn|menu:[^\s\[]*|pass|stem|latexmath|asciimath|indexterm2?):?\[([^\]]*)\]/g,
    (_, body) => ' ' + body.replace(/,/g, ' ')
  );
  text = text.replace(/\[\[([^,\]]+)(?:,([^\]]*))?\]\]/g, (_, id, ref) =>
    ref ? ref.trim() : ''
  );
  text = text.replace(/\(\(\((.+?)\)\)\)/g, '$1');
  // Constrained and unconstrained quotes.
  text = text.replace(/(^|[^\w*])\*(\S|\S.*?\S)\*(?!\w)/g, '$1$2');
  text = text.replace(/\*\*(\S|\S.*?\S)\*\*/g, '$1');
  text = text.replace(/(^|[^\w_])_(\S|\S.*?\S)_(?!\w)/g, '$1$2');
  text = text.replace(/__(\S|\S.*?\S)__/g, '$1');
  text = text.replace(/(^|[^\w`])`(\S|`?\S.*?`?\S)`(?!\w)/g, '$1$2');
  text = text.replace(/(^|[^\w#])#(\S|\S.*?\S)#(?!\w)/g, '$1$2');
  text = text.replace(/(^|[^\w+])\+(\S|\S.*?\S)\+(?![\w+])/g, '$1$2');
  text = text.replace(/\+\+(\S|\S.*?\S)\+\+/g, '$1');
  text = text.replace(/\u0000(\d+)\u0000/g, (_, code) =>
    String.fromCharCode(Number(code))
  );
  return decodeEntities(text)
    .replace(/[ \t]+/g, ' ')
    .trimEnd();
}

const CELL_SPECIFIER = /^(?:(?:\d+)?(?:\.\d+)?\+)?(?:[aehlmsdv])?[.^<>]{0,3}$/;

// In a table the cell specifier sits right before the "|", so after splitting
// it is the tail of the previous piece ("2+|", "a|", ".^|").
function tableRowToText(line) {
  const pieces = line.split('|');
  const cells = [];
  for (let i = 0; i < pieces.length; i += 1) {
    let piece = pieces[i];
    if (i + 1 < pieces.length) {
      const tail = /(?:^|\s)(\S*)$/.exec(piece);
      const spec = tail ? tail[1] : '';
      if (
        spec &&
        CELL_SPECIFIER.test(spec) &&
        /[+<>^aehlmsdv]|\.$/.test(spec)
      ) {
        piece = piece.slice(0, piece.length - spec.length);
      }
    }
    const text = asciidocInlineToText(piece.replace(/\\\|/g, '|')).trim();
    if (text) cells.push(text);
  }
  return cells.join(' | ');
}

export function asciidocToText(source) {
  const lines = source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const out = [];
  let index = 0;

  while (index < lines.length && lines[index].trim() === '') index += 1;

  for (; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (COMMENT_DELIMITER.test(trimmed)) {
      index += 1;
      while (
        index < lines.length &&
        !COMMENT_DELIMITER.test(lines[index].trim())
      )
        index += 1;
      continue;
    }

    const previous = out.length ? out[out.length - 1].trim() : '';
    const legacyUnderline =
      trimmed.length > 4 &&
      underlineLevel(trimmed) >= 0 &&
      previous !== '' &&
      Math.abs(trimmed.length - previous.length) <= 3;
    if (legacyUnderline) continue;

    if (DELIMITER_LINE.test(trimmed)) {
      const isTable =
        /^[|,.:!]={3,}$/.test(trimmed) || trimmed.startsWith('|===');
      index += 1;
      while (index < lines.length && lines[index].trim() !== trimmed) {
        const inner = lines[index];
        if (isTable) {
          if (inner.trim() !== '') out.push(tableRowToText(inner));
        } else {
          out.push(inner.replace(CALLOUT_MARKER, ''));
        }
        index += 1;
      }
      continue;
    }

    if (trimmed.startsWith('//')) continue;
    if (DIRECTIVE_LINE.test(trimmed)) continue;
    if (BREAK_LINE.test(trimmed) || CONTINUATION_LINE.test(trimmed)) continue;

    const attribute = ATTRIBUTE_ENTRY.exec(trimmed);
    if (attribute) {
      if (attribute[1] && attribute[1].trim()) {
        const name = trimmed
          .slice(1)
          .split(':')[0]
          .replace(/^!/, '')
          .replace(/!$/, '');
        out.push(`${name}: ${asciidocInlineToText(attribute[1]).trim()}`);
      }
      continue;
    }

    const anchor = ANCHOR_LINE.exec(trimmed);
    if (anchor) {
      if (anchor[2] && anchor[2].trim())
        out.push(asciidocInlineToText(anchor[2]));
      continue;
    }

    if (BLOCK_ATTRIBUTE_LINE.test(trimmed)) continue;

    const next = index + 1 < lines.length ? lines[index + 1].trim() : '';
    if (
      trimmed !== '' &&
      underlineLevel(next) >= 0 &&
      !DELIMITER_LINE.test(next) &&
      Math.abs(next.length - trimmed.length) <= 3
    ) {
      out.push(asciidocInlineToText(trimmed));
      index += 1;
      continue;
    }

    const heading = /^(={1,6})\s+(.+?)(?:\s+\1)?$/.exec(trimmed);
    if (heading) {
      out.push(asciidocInlineToText(heading[2]));
      continue;
    }

    const blockTitle = BLOCK_TITLE_LINE.exec(trimmed);
    if (blockTitle) {
      out.push(asciidocInlineToText(blockTitle[1]));
      continue;
    }

    let body = line.replace(/^(\s*)>\s?/, '$1');
    body = body.replace(DESCRIPTION_MARKER, '$1 ');
    body = body.replace(LIST_MARKER, '').replace(CALLOUT_MARKER, '');
    body = body.replace(/^(NOTE|TIP|IMPORTANT|WARNING|CAUTION):\s+/, '$1: ');
    out.push(asciidocInlineToText(body));
  }

  const text = out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? `${text}\n` : '';
}
