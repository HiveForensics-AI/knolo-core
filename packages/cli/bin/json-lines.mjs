import { open } from 'node:fs/promises';

// Split at LF bytes before decoding. This keeps a UTF-8 character split across
// reads intact and lets us attribute a decoding error to the exact record.
export async function readJsonLines(file) {
  const docs = [];
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const parts = [];

  function append(bytes) {
    const where = `${file}:${docs.length + 1}`;
    let line;
    try {
      line = decoder.decode(bytes);
    } catch {
      throw new Error(`${where}: invalid UTF-8 in JSON Lines input.`);
    }
    // Accept one file-level BOM from Windows editors, never one per record.
    if (!docs.length && line.startsWith('\uFEFF')) line = line.slice(1);
    let doc;
    try {
      doc = JSON.parse(line);
    } catch {
      throw new Error(`${where}: expected one JSON document per line.`);
    }
    if (typeof doc?.text !== 'string' || !doc.text.trim()) {
      throw new Error(`${where}: expected a document with non-empty "text".`);
    }
    for (const key of ['id', 'heading', 'namespace']) {
      if (Object.hasOwn(doc, key) && typeof doc[key] !== 'string') {
        throw new Error(`${where}: "${key}" must be a string when provided.`);
      }
    }
    docs.push(doc);
  }

  const buffer = Buffer.alloc(64 * 1024);
  const input = await open(file, 'r');
  try {
    for (;;) {
      const { bytesRead } = await input.read(buffer);
      if (!bytesRead) break;
      const chunk = buffer.subarray(0, bytesRead);
      let start = 0;
      let end;
      while ((end = chunk.indexOf(0x0a, start)) !== -1) {
        const tail = chunk.subarray(start, end);
        append(parts.length ? Buffer.concat([...parts, tail]) : tail);
        parts.length = 0;
        start = end + 1;
      }
      // Copy only unfinished lines before the next read reuses the buffer.
      if (start < bytesRead) parts.push(Buffer.from(chunk.subarray(start)));
    }
  } finally {
    await input.close();
  }
  if (parts.length) append(Buffer.concat(parts));
  if (!docs.length) throw new Error(`${file}: JSON Lines input is empty.`);
  return docs;
}
