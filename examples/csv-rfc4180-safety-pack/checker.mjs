// Zero-dependency RFC 4180 CSV safety checker (Apache-2.0).
// Covers BOM stripping, strict UTF-8 decoding, RFC 4180 quoting, formula
// injection neutralization, leading-zero / precision-loss detection, and
// deterministic row-width / duplicate-key validation.

const FATAL_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const FORMULA_TRIGGER_START = /^[=+\-@\t\r]/;
const FORMULA_TRIGGER_AFTER_SPACE = /^[\s\u0000-\u001f]*[=+\-@]/;
const PLAIN_NUMBER = /^[+-]?\d+(?:\.\d+)?$/;
const LONG_DIGIT_ID = /^\d{16,}$/;
const LEADING_ZERO_ID = /^0\d+$/;
const AMBIGUOUS_DATE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;

export function decodeUtf8Csv(input) {
  let text;
  if (typeof input === 'string') {
    text = input;
  } else if (input instanceof Uint8Array) {
    text = FATAL_UTF8.decode(input);
  } else {
    throw new TypeError('CSV input must be a string or Uint8Array.');
  }
  const hasBom = text.startsWith('\uFEFF');
  return {
    text: hasBom ? text.slice(1) : text,
    hasBom,
  };
}

export function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n|\r/, 1)[0] ?? '';
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      else if (ch === ';') semicolons += 1;
    }
  }
  return commas === 0 && semicolons > 0 ? ';' : ',';
}

export function parseCsv(input, { delimiter } = {}) {
  const { text, hasBom } = decodeUtf8Csv(input);
  const sep = delimiter ?? detectDelimiter(text);
  if (text.length === 0) return { rows: [], delimiter: sep, hasBom };

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;
  let line = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          const next = text[i + 1];
          if (
            next !== undefined &&
            next !== sep &&
            next !== '\n' &&
            next !== '\r'
          ) {
            throw new SyntaxError(
              `Unexpected character after closing quote on line ${line}.`
            );
          }
        }
      } else {
        if (ch === '\r') {
          if (text[i + 1] === '\n') i += 1;
          field += '\n';
          line += 1;
        } else if (ch === '\n') {
          field += '\n';
          line += 1;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"') {
      if (!fieldStart) {
        throw new SyntaxError(`Unexpected quote inside unquoted field on line ${line}.`);
      }
      inQuotes = true;
      fieldStart = false;
    } else if (ch === sep) {
      row.push(field);
      field = '';
      fieldStart = true;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push({ line: rowStartLine, cells: row });
      row = [];
      field = '';
      fieldStart = true;
      line += 1;
      rowStartLine = line;
    } else {
      field += ch;
      fieldStart = false;
    }
  }

  if (inQuotes) {
    throw new SyntaxError(`Unterminated quoted field starting on line ${rowStartLine}.`);
  }
  if (row.length > 0 || field.length > 0 || !fieldStart) {
    row.push(field);
    rows.push({ line: rowStartLine, cells: row });
  }
  return { rows, delimiter: sep, hasBom };
}

export function isFormulaRisk(value, { allowNumeric = false } = {}) {
  const text = String(value);
  if (!text) return false;
  if (allowNumeric && PLAIN_NUMBER.test(text)) return false;
  return FORMULA_TRIGGER_START.test(text) || FORMULA_TRIGGER_AFTER_SPACE.test(text);
}

export function sanitizeCsvCell(value, options = {}) {
  const text = String(value);
  return isFormulaRisk(text, options) ? `'${text}` : text;
}

export function serializeCsvRow(cells, { delimiter = ',', numericColumns = new Set() } = {}) {
  return cells
    .map((cell, index) => {
      const safe = sanitizeCsvCell(cell, { allowNumeric: numericColumns.has(index) });
      const needsQuotes =
        safe.includes(delimiter) ||
        safe.includes('"') ||
        safe.includes('\n') ||
        safe.includes('\r');
      return needsQuotes ? `"${safe.replace(/"/g, '""')}"` : safe;
    })
    .join(delimiter);
}

export function validateCsv(input, { primaryKey, numericColumns = [] } = {}) {
  const parsed = parseCsv(input);
  const issues = [];
  if (parsed.rows.length === 0) {
    issues.push({ code: 'empty_csv', line: 1, detail: 'CSV contains no header row.' });
    return { ok: false, delimiter: parsed.delimiter, hasBom: parsed.hasBom, headers: [], rowCount: 0, issues };
  }

  const headerRow = parsed.rows[0];
  const headers = headerRow.cells;
  const seenHeaders = new Set();
  for (let col = 0; col < headers.length; col += 1) {
    const name = headers[col];
    if (!name.trim()) {
      issues.push({ code: 'empty_header', line: headerRow.line, column: col + 1, detail: 'Header name is blank.' });
    } else if (seenHeaders.has(name)) {
      issues.push({ code: 'duplicate_header', line: headerRow.line, column: col + 1, detail: `Duplicate header "${name}".` });
    }
    seenHeaders.add(name);
  }

  const numericSet = new Set(
    numericColumns
      .map((name) => headers.indexOf(name))
      .filter((idx) => idx >= 0)
  );
  const pkIndex = primaryKey ? headers.indexOf(primaryKey) : -1;
  const seenKeys = new Map();

  for (let i = 1; i < parsed.rows.length; i += 1) {
    const { line, cells } = parsed.rows[i];
    if (cells.length !== headers.length) {
      issues.push({
        code: 'row_width_mismatch',
        line,
        detail: `Expected ${headers.length} columns, got ${cells.length}.`,
      });
    }
    if (pkIndex >= 0 && pkIndex < cells.length) {
      const key = cells[pkIndex];
      if (seenKeys.has(key)) {
        issues.push({
          code: 'duplicate_key',
          line,
          column: pkIndex + 1,
          detail: `Duplicate key "${key}" (first seen on line ${seenKeys.get(key)}).`,
        });
      } else {
        seenKeys.set(key, line);
      }
    }
    for (let col = 0; col < cells.length; col += 1) {
      const cell = cells[col];
      if (isFormulaRisk(cell, { allowNumeric: numericSet.has(col) })) {
        issues.push({
          code: 'formula_risk',
          line,
          column: col + 1,
          detail: `Cell starts with spreadsheet formula trigger.`,
        });
      }
      if (LONG_DIGIT_ID.test(cell)) {
        issues.push({
          code: 'precision_loss_risk',
          line,
          column: col + 1,
          detail: `Numeric string with ${cell.length} digits may lose precision in spreadsheets.`,
        });
      }
      if (numericSet.has(col) && LEADING_ZERO_ID.test(cell)) {
        issues.push({
          code: 'leading_zero_in_numeric',
          line,
          column: col + 1,
          detail: `Leading-zero identifier "${cell}" appears in numeric column.`,
        });
      }
      if (AMBIGUOUS_DATE.test(cell)) {
        issues.push({
          code: 'ambiguous_date',
          line,
          column: col + 1,
          detail: `Ambiguous date "${cell}"; prefer YYYY-MM-DD.`,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    delimiter: parsed.delimiter,
    hasBom: parsed.hasBom,
    headers,
    rowCount: parsed.rows.length - 1,
    issues,
  };
}
