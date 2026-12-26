import { BUILT_IN_FORMATS, numberFormat } from './number-format.mjs';
import { openOffice } from './office.mjs';
import { tableParts } from './table-text.mjs';

/**
 * Read the sheets of an .xlsx file. Each has its `name` and the `parts` of its
 * table. Hidden sheets are left out.
 */
export function workbookSheets(bytes) {
  const main = openOffice(bytes);
  const workbook = main.read();
  const strings = readStrings(main.part('sharedStrings'));
  const settings = child(workbook, 'workbookPr')?.attributes;
  const formats = readFormats(main.part('styles')?.read(), {
    is1904: isTrue(settings?.date1904),
  });

  return children(child(workbook, 'sheets'), 'sheet').flatMap(
    ({ attributes }) => {
      const { id, name, state = 'visible' } = attributes;
      const part = main.parts.find((item) => item.id === id);
      // A chart can be a sheet of its own.
      if (part?.type !== 'worksheet' || state !== 'visible') return [];
      return [{ name, parts: tableParts(readRows(part, strings, formats)) }];
    }
  );
}

function children(element, name) {
  return element?.children.filter((item) => item.name === name) ?? [];
}

function child(element, name) {
  return element?.children.find((item) => item.name === name);
}

function isTrue(value) {
  return value === '1' || value === 'true';
}

/** Cells refer to texts by their index. */
function readStrings(part) {
  const strings = [];
  part?.read((item) => {
    if (item.name !== 'si') return false;
    strings.push(textOf(item));
    return true;
  });
  return strings;
}

/** The text of a cell. Its runs have formats, and Japanese text has readings. */
function textOf(element) {
  return element.children
    .map((item) => {
      if (item.name === 't') return decode(item.children.join(''));
      return item.name === 'r' ? textOf(item) : '';
    })
    .join('');
}

/** Excel writes characters that XML does not allow like `_x000D_`. */
function decode(text) {
  return text.replace(/_x([\da-f]{4})_/giu, (_, code) =>
    String.fromCharCode(parseInt(code, 16))
  );
}

/** For each style of a cell, a function that writes a number. */
function readFormats(styles, options) {
  const codes = new Map(
    children(child(styles, 'numFmts'), 'numFmt').map(({ attributes }) => [
      attributes.numFmtId,
      attributes.formatCode,
    ])
  );
  return children(child(styles, 'cellXfs'), 'xf').map(({ attributes }) => {
    const id = attributes.numFmtId;
    const code = codes.get(id) || BUILT_IN_FORMATS[id] || 'General';
    return numberFormat(code, options);
  });
}

function readRows(sheet, strings, formats) {
  const rows = [];
  let number = 0;
  sheet.read((row) => {
    if (row.name !== 'row') return false;
    number = Number(row.attributes.r ?? number + 1);
    const cells = [];
    for (const cell of children(row, 'c')) {
      const column = columnOf(cell.attributes.r) ?? cells.length;
      cells[column] = readCell(cell, strings, formats);
    }
    rows.push({ number, cells });
    return true;
  });
  return rows;
}

/** The index of the column in a reference such as `AB12`. */
function columnOf(reference = '') {
  const [letters] = /^[A-Z]{1,3}(?=\d)/u.exec(reference) ?? [];
  let index = 0;
  for (const letter of letters ?? '')
    index = index * 26 + letter.charCodeAt(0) - 64;
  return letters && index - 1;
}

function readCell(cell, strings, formats) {
  const { t: type = 'n', s: style = 0 } = cell.attributes;
  const value = child(cell, 'v')?.children.join('').trim() ?? '';
  switch (type) {
    case 's':
      return strings[value] ?? '';
    case 'inlineStr':
      return textOf(child(cell, 'is') ?? cell);
    case 'b':
      return isTrue(value) ? 'TRUE' : 'FALSE';
    default: {
      const isNumber = type === 'n' && value && !Number.isNaN(Number(value));
      return isNumber && formats[style]
        ? formats[style](Number(value))
        : decode(value);
    }
  }
}
