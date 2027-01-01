// Read explicit pipe tables within one hit. Keep the source text for inline
// markup, except for the backslash that keeps a pipe inside a cell.
function cells(line) {
  if (!line.trimEnd().endsWith('|')) return null;
  const row = [];
  let value = '';
  for (let i = 1; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && line[i + 1] === '\\') {
      value += '\\\\';
      i++;
    } else if (ch === '\\' && line[i + 1] === '|') {
      value += '|';
      i++;
    } else if (ch === '|') {
      row.push(value.trim());
      value = '';
    } else value += ch;
  }
  return !value.trim() && row.length >= 2 ? row : null;
}

function tableLine(line, block) {
  let i = 0;
  let column = 0;
  function skipSpaces() {
    while (line[i] === ' ' || line[i] === '\t') {
      column += line[i++] === '\t' ? 4 - (column % 4) : 1;
    }
  }
  skipSpaces();
  if (i === line.length) return null;

  if (block.fence) {
    const { indent, marker } = block.fence;
    if (column >= indent) {
      const close = /^(`{3,}|~{3,})[ \t]*$/.exec(line.slice(i));
      if (column <= indent + 3 && close?.[1].startsWith(marker))
        block.fence = null;
      return null;
    }
    // A dedent ends a list item, including any unclosed fence in it.
    block.fence = null;
  }

  // A fence may start several lines after its list marker. Measure its
  // indentation from the item's content column, not the start of the line.
  const { lists } = block;
  while (lists.at(-1).indent > column) lists.pop();
  while (column <= lists.at(-1).indent + 3) {
    const item = /^(?:[-+*]|\d{1,9}[.)])(?=[ \t]|$)/.exec(line.slice(i));
    if (!item) break;
    i += item[0].length;
    column += item[0].length;
    const end = column;
    skipSpaces();
    lists.push({
      indent: i === line.length || column > end + 4 ? end + 1 : column,
    });
  }
  const { indent } = lists.at(-1);
  if (column > indent + 3) return null;
  const content = line.slice(i);
  const marker = /^(`{3,}|~{3,})/.exec(content)?.[1];
  // A backtick in the info string can make this an inline code span.
  if (marker && (marker[0] !== '`' || !content.includes('`', marker.length)))
    block.fence = { marker, indent };
  return content.startsWith('|') ? content : null;
}

const scanLimit = 256 * 1024;
const lineLimit = 512;
const rowLimit = 3;

export function tableRows(text, target) {
  const matches = [];
  let truncated = text.length > scanLimit;
  const lines = text.slice(0, scanLimit).split(/\r\n?|\n/);
  if (truncated) lines.pop(); // Do not interpret a partial last row.

  const block = { lists: [{ indent: 0 }], fence: null };
  let header = null;
  let previous = null;
  for (const [i, line] of lines.entries()) {
    const parent = block.lists.at(-1);
    const content = tableLine(line, block);
    if (content === null || parent !== block.lists.at(-1))
      header = previous = null;
    if (content === null) continue;

    if (line.length > lineLimit) {
      truncated = true;
      previous = null;
      if (!content.trimEnd().endsWith('|')) header = null;
      continue;
    }
    const row = cells(content);
    if (!row) {
      header = previous = null;
      continue;
    }
    if (!header) {
      // A row of dashes inside the body often means missing values.
      // Only the line immediately after a candidate header can set columns.
      if (
        previous?.length === row.length &&
        previous.every(Boolean) &&
        row.every((cell) => /^:?-+:?$/.test(cell))
      ) {
        header = previous;
      }
      previous = row;
      continue;
    }
    if (header.length !== row.length || !row.includes(target)) continue;
    if (matches.length === rowLimit) {
      truncated = true;
      break;
    }
    matches.push({
      line: i + 1,
      cells: row.map((value, j) => ({ header: header[j], value })),
    });
  }
  return { matches, truncated };
}

export function printTableRows(table) {
  if (!table) return;
  for (const row of table.matches) {
    const fields = row.cells.map(
      ({ header, value }) =>
        `${JSON.stringify(header)}=${JSON.stringify(value)}`
    );
    console.log(`   table line ${row.line}: ${fields.join(' | ')}`);
  }
  if (table.truncated) console.log('   table: display limit reached');
  else if (!table.matches.length) console.log('   table: no matching row');
}
