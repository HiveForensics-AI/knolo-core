import { tableParts } from './table-text.mjs';

const DELIMITERS = [',', ';', '\t', '|'];
const SAMPLE_ROWS = 20;

/**
 * Read a .csv or .tsv file as text. A long one has parts of about a page, with
 * a `name` such as `row=41-80`. That is how RFC 7111 links to rows of a file.
 */
export function csvParts(bytes) {
  const text = decodeCsv(bytes);
  const rows = [];
  for (const cells of readRows(text, delimiterOf(text)))
    rows.push({ number: rows.length + 1, cells });
  const parts = tableParts(rows);
  return parts.map(({ first, last, text: table }) => ({
    name: parts.length > 1 ? `row=${first}-${last}` : '',
    text: table,
  }));
}

/** Excel writes UTF-16 and, for most .csv files, the encoding of Windows. */
function decodeCsv(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The one that gives the most rows the same number of cells. */
function delimiterOf(text) {
  let best = { rows: 0, cells: 1 };
  for (const delimiter of DELIMITERS) {
    const counts = new Map();
    let left = SAMPLE_ROWS;
    for (const { length } of readRows(text, delimiter)) {
      if (length > 1) counts.set(length, (counts.get(length) ?? 0) + 1);
      left -= 1;
      if (left === 0) break;
    }
    for (const [cells, rows] of counts)
      if (rows > best.rows || (rows === best.rows && cells > best.cells))
        best = { rows, cells, delimiter };
  }
  return best.delimiter ?? ',';
}

function* readRows(text, delimiter) {
  const other = `[^${delimiter}\\r\\n]*`;
  const cell = new RegExp(` *"([^"]*(?:""[^"]*)*)"(${other})|(${other})`, 'uy');
  let cells = [];
  let index = 0;
  while (index < text.length) {
    cell.lastIndex = index;
    const [whole, quoted, rest, plain] = cell.exec(text);
    cells.push(plain ?? quoted.replaceAll('""', '"') + rest);
    index += whole.length;
    if (text[index] === delimiter) {
      index += 1;
      if (index < text.length) continue;
      cells.push('');
    }
    yield cells;
    cells = [];
    index += text.startsWith('\r\n', index) ? 2 : 1;
  }
}
