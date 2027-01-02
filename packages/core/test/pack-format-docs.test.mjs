import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildPack, inspectPackV4, mountPack } from '../dist/index.js';
import { tokenize } from '../dist/tokenize.js';

const spec = readFileSync(new URL('../DOCS.md', import.meta.url), 'utf8')
  .split('### Version 4 container')[1]
  .split('### Version 3 layout')[0];

/** The rows of the table with this first column, without the code marks. */
function table(firstColumn) {
  const lines = spec.split(/\r?\n/);
  const rows = lines.slice(
    lines.findIndex((line) => line.startsWith(`| ${firstColumn} |`)) + 2
  );
  return rows
    .slice(
      0,
      rows.findIndex((line) => !line.startsWith('|'))
    )
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.replaceAll('`', '').trim())
    );
}

const digestOf = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('hex')}`;

/** A reader that knows only the tables in DOCS.md. */
function readAsDocumented(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (from, length) =>
    new TextDecoder().decode(bytes.subarray(from, from + length));
  const header = {};
  for (const [offset, type, field] of table('Offset')) {
    const at = Number(offset);
    if (type === 'u16') header[field] = view.getUint16(at, true);
    else if (type === 'u32') header[field] = view.getUint32(at, true);
    else header[field] = text(at, parseInt(type, 10)).replace(/\0+$/, '');
  }
  const directoryStart = 192 + header.manifestLength;
  return {
    header,
    manifestBytes: bytes.subarray(192, directoryStart),
    directory: JSON.parse(text(directoryStart, header.directoryLength)),
  };
}

test('DOCS.md describes the version 4 container that buildPack writes', async () => {
  const docs = [
    {
      id: 'calls',
      heading: 'Calls',
      namespace: 'api',
      text: 'Throttle and debounce limit calls. A throttle is a limit.',
    },
    { id: 'refunds', text: 'Refunds take ten days.' },
  ];
  const bytes = await buildPack(docs, {
    semantic: {
      enabled: true,
      modelId: 'test-model',
      embeddings: [new Float32Array([1, 0]), new Float32Array([0, 1])],
    },
  });
  const { header, manifestBytes, directory } = readAsDocumented(bytes);
  const inspected = inspectPackV4(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  );

  assert.equal(header.magic, 'KNLOV4');
  assert.equal(header.version, 4);
  assert.equal(header.flags, 0);
  assert.equal(header.reserved, 0);
  assert.equal(
    header.headerLength,
    192 + header.manifestLength + header.directoryLength
  );
  assert.equal(header.sectionCount, directory.length);
  assert.equal(header.manifestDigest, digestOf(manifestBytes));
  assert.equal(header.manifestDigest, inspected.manifestDigest);
  assert.equal(header.packDigest, inspected.packDigest);
  assert.deepEqual(directory, inspected.sections);

  // The section table names every section, with its encoding and need.
  assert.deepEqual(
    directory.map((entry) => [entry.name, entry.encoding, entry.required]),
    table('Section').map(([name, encoding, required]) => [
      name,
      encoding,
      required === 'yes',
    ])
  );
  const last = directory.at(-1);
  assert.equal(
    header.packDigest,
    digestOf(bytes.subarray(header.headerLength, last.offset + last.length))
  );
  const section = {};
  for (const entry of directory) {
    const body = bytes.subarray(entry.offset, entry.offset + entry.length);
    assert.equal(entry.schema, 1);
    assert.equal(entry.digest, digestOf(body));
    section[entry.name] =
      entry.encoding === 'json'
        ? JSON.parse(new TextDecoder().decode(body))
        : body;
  }
  assert.deepEqual(
    section.manifest,
    JSON.parse(new TextDecoder().decode(manifestBytes))
  );
  assert.deepEqual(
    section.chunks.map(({ docId, heading, namespace, text }) => ({
      docId,
      heading,
      namespace,
      text,
    })),
    docs.map(({ id, heading = null, namespace = null, text }) => ({
      docId: id,
      heading,
      namespace,
      text,
    }))
  );

  // termId, blockId+1, pos+1, pos+1, ..., 0, blockId+1, ..., 0, 0, termId, ...
  const { postings, lexicon } = section;
  const values = new DataView(
    postings.buffer,
    postings.byteOffset,
    postings.byteLength
  );
  const terms = new Map(lexicon.map(([term, id]) => [id, term]));
  const found = [];
  let at = 0;
  const next = () => values.getUint32(at++ * 4, true);
  while (at < postings.byteLength / 4) {
    const term = terms.get(next());
    for (let block = next(); block !== 0; block = next()) {
      for (let pos = next(); pos !== 0; pos = next()) {
        found.push(`${block - 1} ${pos - 1} ${term}`);
      }
    }
  }
  const expected = docs.flatMap(({ text }, block) =>
    tokenize(text).map(({ term, pos }) => `${block} ${pos} ${term}`)
  );
  assert.deepEqual(found.sort(), expected.sort());
  assert.equal((await mountPack({ src: bytes })).meta.version, 4);
});
