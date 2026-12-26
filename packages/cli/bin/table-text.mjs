// A document of about a page, so that a question finds the rows it needs.
const PART_LENGTH = 4000;
// A small workbook can use one long text in very many cells.
const MAX_LENGTH = 100_000_000;
// How many rows to look at for the names of the columns.
const HEAD_ROWS = 20;

/**
 * Lays out a table with one line per row and splits a long one into parts. A
 * part has the numbers of its `first` and `last` row. The rows above the data,
 * with the names of the columns, are in each part.
 */
export function tableParts(rows) {
  const used = new Set();
  // Most cells of a sheet do not exist. `forEach` skips them.
  for (const { cells } of rows)
    cells.forEach((cell, column) => cell.trim() && used.add(column));
  const columns = [...used].sort((a, b) => a - b);
  const head = headOf(rows.slice(0, HEAD_ROWS), columns);
  const parts = [];
  let length = PART_LENGTH;
  let total = 0;
  for (const { number, cells } of rows) {
    const line = lineOf(cells, columns);
    if (!line) continue;
    total += line.length;
    if (total > MAX_LENGTH) throw new Error('Table is too long.');
    length += line.length;
    if (length < PART_LENGTH) {
      parts.at(-1).text += `\n${line}`;
      parts.at(-1).last = number;
    } else {
      const text = parts.length > 0 ? head + line : line;
      parts.push({ first: number, last: number, text });
      length = line.length;
    }
  }
  return parts;
}

function lineOf(cells, columns) {
  const texts = columns.map((column) =>
    (cells[column] ?? '').replace(/\s+/gu, ' ').trim()
  );
  return texts.slice(0, texts.findLastIndex((text) => text) + 1).join(' | ');
}

/** The rows to the first one that is about as full as the others. */
function headOf(rows, columns) {
  const counts = rows.map(
    ({ cells }) => cells.filter((cell) => cell.trim()).length
  );
  const widest = Math.max(...counts);
  if (widest < 2) return '';
  const header = counts.findIndex((count) => count * 2 > widest);
  const lines = rows
    .slice(0, header + 1)
    .map(({ cells }) => lineOf(cells, columns))
    .filter((line) => line);
  const head = lines.join('\n');
  // Data without names starts with a row of numbers.
  if (!/\p{L}/u.test(head)) return '';
  // The names are enough when there is much text above them.
  return `${head.length > PART_LENGTH / 2 ? lines.at(-1) : head}\n`;
}
