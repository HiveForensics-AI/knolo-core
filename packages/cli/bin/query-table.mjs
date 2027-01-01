// Read explicit pipe tables within one hit. Keep the source text for inline
// markup, except for the backslash that keeps a pipe inside a cell.
function cells(line) {
  if (!/^ {0,3}\|/.test(line) || !line.trimEnd().endsWith('|')) return null;
  const row = [];
  let value = '';
  for (let i = line.indexOf('|') + 1; i < line.length; i++) {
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

function columns(space, column = 0) {
  for (const ch of space) column += ch === '\t' ? 4 - (column % 4) : 1;
  return column;
}

function openingFence(line) {
  const list = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?=[ \t])/.exec(line);
  const start = list?.[0].length ?? 0;
  const open = /^([ \t]*)(`{3,}|~{3,})/.exec(line.slice(start));
  if (!open) return null;
  const indent = columns(open[1], start);
  if (indent - start > (list ? 4 : 3)) return null;
  // A backtick in the info string can make this an inline code span.
  if (open[2][0] === '`' && line.includes('`', start + open[0].length))
    return null;
  return { marker: open[2], indent: list ? indent : 0 };
}

const scanLimit = 256 * 1024;
const lineLimit = 512;
const rowLimit = 3;

export function tableRows(text, target) {
  const matches = [];
  let truncated = text.length > scanLimit;
  const lines = text.slice(0, scanLimit).split(/\r\n?|\n/);
  if (truncated) lines.pop(); // Do not interpret a partial last row.

  let fence = null;
  let header = null;
  let previous = null;
  for (const [i, line] of lines.entries()) {
    if (fence) {
      const space = /^[ \t]*/.exec(line)[0];
      const indent = columns(space);
      if (indent >= fence.indent || space.length === line.length) {
        const close = /^(`{3,}|~{3,})[ \t]*$/.exec(line.slice(space.length));
        if (indent <= fence.indent + 3 && close?.[1].startsWith(fence.marker))
          fence = null;
        continue;
      }
      // A dedent ends a list item, including any unclosed fence in it.
    }
    fence = openingFence(line);

    if (line.length > lineLimit && /^ {0,3}\|/.test(line)) {
      truncated = true;
      previous = null;
      if (!line.trimEnd().endsWith('|')) header = null;
      continue;
    }
    const row = cells(line);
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
