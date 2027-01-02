import { inflateSync } from 'node:zlib';

type PdfObject = {
  id: number;
  dict: string;
  stream: Uint8Array | null;
};

function latin1(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('latin1');
}

function findObjects(source: string): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>();
  const pattern = /(\d+)\s+0\s+obj\b/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    const id = Number(match[1]);
    const start = match.index + match[0].length;
    const end = source.indexOf('endobj', start);
    if (end < 0) throw new Error(`PDF object ${id} is missing endobj.`);
    const body = source.slice(start, end);
    const streamAt = body.indexOf('stream');
    if (streamAt >= 0) {
      const dict = body.slice(0, streamAt);
      let streamStart = streamAt + 'stream'.length;
      if (body[streamStart] === '\r') streamStart += 1;
      if (body[streamStart] === '\n') streamStart += 1;
      const streamEnd = body.lastIndexOf('endstream');
      if (streamEnd < 0)
        throw new Error(`PDF object ${id} is missing endstream.`);
      let raw = body.slice(streamStart, streamEnd);
      if (raw.endsWith('\n')) raw = raw.slice(0, -1);
      if (raw.endsWith('\r')) raw = raw.slice(0, -1);
      objects.set(id, {
        id,
        dict,
        stream: Uint8Array.from(Buffer.from(raw, 'latin1')),
      });
    } else {
      objects.set(id, { id, dict: body, stream: null });
    }
    pattern.lastIndex = end + 'endobj'.length;
  }
  return objects;
}

function dictRef(dict: string, key: string): number | null {
  const match = new RegExp(`/${key}\\s+(\\d+)\\s+0\\s+R`).exec(dict);
  return match ? Number(match[1]) : null;
}

function dictRefs(dict: string, key: string): number[] {
  const match = new RegExp(`/${key}\\s*\\[([^\\]]*)\\]`).exec(dict);
  if (!match) return [];
  return [...match[1].matchAll(/(\d+)\s+0\s+R/g)].map((item) =>
    Number(item[1])
  );
}

function decodeStream(object: PdfObject): Uint8Array {
  if (!object.stream) return new Uint8Array();
  if (
    /\/Filter\s*\/FlateDecode/.test(object.dict) ||
    /\/Filter\s*\[\s*\/FlateDecode/.test(object.dict)
  ) {
    return Uint8Array.from(inflateSync(object.stream));
  }
  if (/\/Filter\b/.test(object.dict))
    throw new Error(
      'This prototype reads uncompressed or FlateDecode PDF streams.'
    );
  return object.stream;
}

function collectPages(
  objects: Map<number, PdfObject>,
  id: number,
  seen: Set<number>
): number[] {
  if (seen.has(id)) return [];
  seen.add(id);
  const object = objects.get(id);
  if (!object)
    throw new Error(`PDF page tree references missing object ${id}.`);
  if (/\/Type\s*\/Pages\b/.test(object.dict)) {
    return dictRefs(object.dict, 'Kids').flatMap((kid) =>
      collectPages(objects, kid, seen)
    );
  }
  if (/\/Type\s*\/Page\b/.test(object.dict)) return [id];
  return [];
}

function pageContentBytes(
  objects: Map<number, PdfObject>,
  page: PdfObject
): Uint8Array {
  const single = dictRef(page.dict, 'Contents');
  if (single !== null) {
    const content = objects.get(single);
    if (!content) throw new Error(`PDF page ${page.id} is missing contents.`);
    return decodeStream(content);
  }
  const many = dictRefs(page.dict, 'Contents');
  if (many.length === 0) return new Uint8Array();
  const parts = many.map((id) => {
    const content = objects.get(id);
    if (!content) throw new Error(`PDF page ${page.id} is missing contents.`);
    return decodeStream(content);
  });
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

type ContentToken =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'name'; value: string }
  | { type: 'array'; value: ContentToken[] }
  | { type: 'op'; value: string };

class ContentLexer {
  source: string;
  index = 0;

  constructor(source: string) {
    this.source = source;
  }

  skip(): void {
    while (this.index < this.source.length) {
      const char = this.source[this.index] ?? '';
      if (/\s/.test(char)) {
        this.index += 1;
        continue;
      }
      if (char === '%') {
        while (
          this.index < this.source.length &&
          this.source[this.index] !== '\n'
        )
          this.index += 1;
        continue;
      }
      break;
    }
  }

  next(): ContentToken | null {
    this.skip();
    if (this.index >= this.source.length) return null;
    const char = this.source[this.index] ?? '';
    if (char === '(') return { type: 'string', value: this.literal() };
    if (char === '<' && this.source[this.index + 1] !== '<')
      return { type: 'string', value: this.hex() };
    if (char === '[') return { type: 'array', value: this.array() };
    if (char === '/') return { type: 'name', value: this.name() };
    if (char === '-' || char === '+' || char === '.' || /\d/.test(char))
      return { type: 'number', value: this.number() };
    return { type: 'op', value: this.operator() };
  }

  literal(): string {
    this.index += 1;
    let depth = 1;
    let value = '';
    while (this.index < this.source.length && depth > 0) {
      const char = this.source[this.index++] ?? '';
      if (char === '\\') {
        const next = this.source[this.index++] ?? '';
        if (next === 'n') value += '\n';
        else if (next === 'r') value += '\r';
        else if (next === 't') value += '\t';
        else if (next === 'b') value += '\b';
        else if (next === 'f') value += '\f';
        else if (next === '(' || next === ')' || next === '\\') value += next;
        else if (/[0-7]/.test(next)) {
          let octal = next;
          for (
            let count = 0;
            count < 2 && /[0-7]/.test(this.source[this.index] ?? '');
            count += 1
          )
            octal += this.source[this.index++];
          value += String.fromCharCode(Number.parseInt(octal, 8));
        } else value += next;
        continue;
      }
      if (char === '(') {
        depth += 1;
        value += char;
        continue;
      }
      if (char === ')') {
        depth -= 1;
        if (depth > 0) value += char;
        continue;
      }
      value += char;
    }
    return value;
  }

  hex(): string {
    const end = this.source.indexOf('>', this.index + 1);
    if (end < 0) throw new Error('Unterminated PDF hex string.');
    const hex = this.source.slice(this.index + 1, end).replace(/\s+/g, '');
    this.index = end + 1;
    const padded = hex.length % 2 === 0 ? hex : `${hex}0`;
    let value = '';
    for (let index = 0; index < padded.length; index += 2)
      value += String.fromCharCode(
        Number.parseInt(padded.slice(index, index + 2), 16)
      );
    return value;
  }

  array(): ContentToken[] {
    this.index += 1;
    const items: ContentToken[] = [];
    while (true) {
      this.skip();
      if (this.source[this.index] === ']') {
        this.index += 1;
        return items;
      }
      const token = this.next();
      if (!token) throw new Error('Unterminated PDF array.');
      items.push(token);
    }
  }

  name(): string {
    this.index += 1;
    const start = this.index;
    while (
      this.index < this.source.length &&
      !/[\s\[\]()<>{}/%]/.test(this.source[this.index] ?? '')
    )
      this.index += 1;
    return this.source.slice(start, this.index);
  }

  number(): number {
    const start = this.index;
    this.index += 1;
    while (
      this.index < this.source.length &&
      /[0-9.]/.test(this.source[this.index] ?? '')
    )
      this.index += 1;
    return Number(this.source.slice(start, this.index));
  }

  operator(): string {
    const start = this.index;
    while (
      this.index < this.source.length &&
      !/[\s\[\]()<>{}/%]/.test(this.source[this.index] ?? '')
    )
      this.index += 1;
    return this.source.slice(start, this.index);
  }
}

function extractLines(content: string): string[] {
  const lexer = new ContentLexer(content);
  const lines: string[] = [];
  let current = '';
  let y: number | null = null;
  const stack: ContentToken[] = [];

  const flush = () => {
    lines.push(current.replace(/[ \t]+$/g, ''));
    current = '';
  };

  const append = (text: string) => {
    const parts = text.split(/\r?\n/);
    current += parts[0] ?? '';
    for (let index = 1; index < parts.length; index += 1) {
      flush();
      current += parts[index] ?? '';
    }
  };

  while (true) {
    const token = lexer.next();
    if (!token) break;
    if (token.type !== 'op') {
      stack.push(token);
      continue;
    }
    const op = token.value;
    if (op === 'Tj' || op === "'" || op === '"') {
      if (op === "'" || op === '"') {
        if (current.length > 0 || lines.length > 0) flush();
      }
      const value = [...stack].reverse().find((item) => item.type === 'string');
      if (value && value.type === 'string') append(value.value);
      stack.length = 0;
      continue;
    }
    if (op === 'TJ') {
      const array = [...stack].reverse().find((item) => item.type === 'array');
      if (array && array.type === 'array') {
        for (const item of array.value) {
          if (item.type === 'string') append(item.value);
          else if (item.type === 'number' && item.value < -80) current += ' ';
        }
      }
      stack.length = 0;
      continue;
    }
    if (op === 'Td' || op === 'TD') {
      const ty = stack.filter((item) => item.type === 'number').at(-1);
      if (ty && ty.type === 'number' && ty.value !== 0) {
        if (current.length > 0 || lines.length > 0) flush();
        y = (y ?? 0) + ty.value;
      }
      stack.length = 0;
      continue;
    }
    if (op === 'Tm') {
      const numbers = stack.filter((item) => item.type === 'number');
      const nextY = numbers.at(-1);
      if (nextY && nextY.type === 'number') {
        if (
          y !== null &&
          Math.abs(nextY.value - y) > 1 &&
          (current.length > 0 || lines.length > 0)
        )
          flush();
        y = nextY.value;
      }
      stack.length = 0;
      continue;
    }
    if (op === 'T*') {
      if (current.length > 0 || lines.length > 0) flush();
      stack.length = 0;
      continue;
    }
    if (op === 'BT') {
      stack.length = 0;
      continue;
    }
    if (op === 'ET') {
      if (current.length > 0) flush();
      stack.length = 0;
      continue;
    }
    stack.length = 0;
  }
  if (current.length > 0) flush();
  return lines.filter(
    (line, index, all) => !(line === '' && index === all.length - 1)
  );
}

export type ExtractedPdfPageV1 = {
  page: number;
  lines: string[];
  text: string;
};

export function extractPdfPages(bytes: Uint8Array): ExtractedPdfPageV1[] {
  if (bytes.length < 5 || latin1(bytes.slice(0, 5)) !== '%PDF-')
    throw new Error('Input is not a PDF.');
  const source = latin1(bytes);
  const objects = findObjects(source);
  const catalog = [...objects.values()].find((object) =>
    /\/Type\s*\/Catalog\b/.test(object.dict)
  );
  if (!catalog) throw new Error('PDF catalog is missing.');
  const pagesId = dictRef(catalog.dict, 'Pages');
  if (pagesId === null) throw new Error('PDF catalog is missing /Pages.');
  const pageIds = collectPages(objects, pagesId, new Set());
  if (pageIds.length === 0) throw new Error('PDF has no pages.');
  return pageIds.map((id, index) => {
    const page = objects.get(id);
    if (!page) throw new Error(`PDF page object ${id} is missing.`);
    const content = latin1(pageContentBytes(objects, page));
    const lines = extractLines(content);
    return {
      page: index + 1,
      lines,
      text: lines.join('\n'),
    };
  });
}
