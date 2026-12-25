// Writes V4 packs a reader has to mount and V4 packs it has to refuse. The
// TypeScript runtime decides which is which.
//
//   node conformance/packs/emit-v4-containers.mjs          write the vectors
//   node conformance/packs/emit-v4-containers.mjs --check  compare them
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { mountPack } from '../../packages/core/dist/index.js';

const FIXED_HEADER = 192;
const sha256 = (bytes) =>
  `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
const bytesOf = (value) =>
  Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));

const chunk = {
  text: 'alpha beta',
  heading: 'Greek',
  docId: 'a',
  namespace: 'docs',
  len: 2,
};
const metadata = (blocks = 1, extra = {}) => ({
  version: 4,
  stats: { docs: blocks, blocks, terms: 2, avgBlockLen: 2 },
  ...extra,
});
const base = () => ({
  metadata: metadata(),
  lexicon: [
    ['alpha', 1],
    ['beta', 2],
  ],
  postings: Buffer.from(Uint32Array.of(1, 1, 1, 0, 0, 2, 1, 2, 0, 0).buffer),
  chunks: [chunk],
  manifest: { version: 4, sources: [] },
});

/**
 * Lays out a container whose lengths and digests are right for whatever it
 * holds. Each hook can then make one thing wrong and leave the rest intact.
 */
function container(sections, hooks = {}) {
  const parts = Object.entries(sections).map(([name, value]) => ({
    name,
    bytes: bytesOf(value),
  }));
  const manifest = hooks.headerManifest ?? bytesOf(sections.manifest);
  const layout = (headerLength) => {
    let offset = headerLength;
    let entries = parts.map(({ name, bytes }) => {
      offset += hooks.gap ?? 0;
      const entry = {
        name,
        schema: 1,
        encoding: name === 'postings' ? 'raw' : 'json',
        required: !['semantic', 'claims', 'notes'].includes(name),
        capabilities: [],
        offset,
        length: bytes.length,
        digest: sha256(bytes),
      };
      offset += bytes.length;
      return entry;
    });
    entries = hooks.directory?.(entries, headerLength) ?? entries;
    return Buffer.from(JSON.stringify(entries));
  };
  let headerLength = FIXED_HEADER;
  let directory;
  for (;;) {
    directory = layout(headerLength);
    const next = FIXED_HEADER + manifest.length + directory.length;
    if (next === headerLength) break;
    headerLength = next;
  }
  const body = Buffer.concat(
    parts.flatMap(({ bytes }) => [Buffer.alloc(hooks.gap ?? 0, 0x2e), bytes])
  );
  const header = Buffer.alloc(FIXED_HEADER);
  header.write('KNLOV4\0\0', 0, 'latin1');
  header.writeUInt16LE(4, 8);
  header.writeUInt32LE(headerLength, 12);
  header.writeUInt32LE(JSON.parse(directory).length, 16);
  header.writeUInt32LE(manifest.length, 20);
  header.writeUInt32LE(directory.length, 24);
  header.write(sha256(manifest), 32, 'latin1');
  header.write(sha256(body), 112, 'latin1');
  hooks.header?.(header);
  return Buffer.concat([
    header,
    manifest,
    directory,
    body,
    hooks.trailing ?? Buffer.alloc(0),
  ]);
}

const withSections = (changes, hooks) =>
  container({ ...base(), ...changes }, hooks);
const without = (name) => {
  const { [name]: _, ...sections } = base();
  return container(sections, {
    headerManifest: bytesOf(base().manifest),
  });
};
const withEntry = (name, changes) =>
  withSections(
    {},
    {
      directory: (entries, headerLength) =>
        entries.map((entry) =>
          entry.name === name
            ? { ...entry, ...changes(entry, headerLength) }
            : entry
        ),
    }
  );
const withChunk = (changes) =>
  withSections({ chunks: [{ ...chunk, ...changes }] });
const withLexicon = (...entries) => withSections({ lexicon: entries });
const semantic = (changes) =>
  withSections({
    semantic: {
      version: 1,
      modelId: 'fixture',
      encoding: 'int8_l2norm',
      dims: 2,
      perVectorScale: true,
      vecs: [127, -128],
      scales: [65535],
      ...changes,
    },
  });
const claims = (changes) =>
  withSections({
    claims: {
      version: 1,
      nodes: [{ id: 'n', label: 'Alpha' }],
      edges: [],
      ...changes,
    },
  });

const MOUNTED = {
  'one chunk': container(base()),
  'sections in another order': container(
    Object.fromEntries(Object.entries(base()).reverse())
  ),
  'unused bytes between sections': withSections({}, { gap: 7 }),
  'bytes after the last section': withSections(
    {},
    { trailing: Buffer.from('trailing') }
  ),
  'header flags and reserved bytes': withSections(
    {},
    {
      header(header) {
        header.writeUInt16LE(1, 10);
        header.writeUInt32LE(1, 28);
      },
    }
  ),
  'an optional section it does not know': withSections({ notes: ['later'] }),
  'numbers written as JSON allows': withSections({
    metadata: Buffer.from(
      '{"stats":{"terms":2.0,"avgBlockLen":2e0,"blocks":1e0,"docs":1},"version":4.0}'
    ),
    lexicon: Buffer.from('[ ["alpha", 1.0], ["beta", 2e0] ]'),
  }),
  'a byte order mark': withSections({
    chunks: Buffer.from(`\ufeff${JSON.stringify([chunk])}`),
  }),
  'a repeated key': withSections({
    chunks: Buffer.from('[{"text":"old","text":"alpha beta","len":2}]'),
  }),
  'text that needs escapes': withSections({
    metadata: metadata(3),
    chunks: [
      { text: 'line one\nsays "hi"\t\\ [\u0000] {x}', docId: 'a"b\\' },
      { text: 'Zoë 請求書 😀', heading: 'naïve', namespace: 'é' },
      { text: '', heading: null, docId: null, namespace: null, len: 0 },
    ],
    lexicon: [
      ['zoe', 1],
      ['請求書', 2],
      ['["x",9]', 3],
    ],
    postings: Buffer.from(Uint32Array.of(1, 2, 1, 0, 0, 2, 2, 2, 0, 0).buffer),
  }),
  'escaped characters outside ASCII': withSections({
    chunks: Buffer.from(
      '[{"text":"Zo\\u00eb \\ud83d\\ude00","docId":"\\u8acb","len":2}]'
    ),
  }),
  'no chunks': withSections({
    metadata: metadata(0),
    lexicon: [],
    postings: Buffer.alloc(0),
    chunks: [],
  }),
  'semantic vectors': semantic({}),
  'semantic vectors without scales': semantic({ scales: undefined }),
  'a claim graph': claims({}),
};

const REFUSED = {
  'only the magic': container(base()).subarray(0, 8),
  'a short header': container(base()).subarray(0, FIXED_HEADER - 1),
  'a truncated body': container(base()).subarray(0, -1),
  'format version 5': withSections(
    {},
    { header: (header) => header.writeUInt16LE(5, 8) }
  ),
  'a header length that does not add up': withSections(
    {},
    {
      header: (header) => header.writeUInt32LE(header.readUInt32LE(12) + 1, 12),
    }
  ),
  'a section count that is too low': withSections(
    {},
    { header: (header) => header.writeUInt32LE(4, 16) }
  ),
  'another manifest digest': withSections(
    {},
    { header: (header) => header.write('0', 39, 'latin1') }
  ),
  'another pack digest': withSections(
    {},
    { header: (header) => header.write('0', 119, 'latin1') }
  ),
  'bytes after the pack digest': withSections(
    {},
    { header: (header) => header.write('x', 190, 'latin1') }
  ),
  'another section digest': withEntry('lexicon', () => ({
    digest: sha256(Buffer.from('other')),
  })),
  'a changed byte between sections': (() => {
    const bytes = withSections({}, { gap: 7 });
    bytes[bytes.readUInt32LE(12)] ^= 1;
    return bytes;
  })(),
  'a section that is listed twice': withSections(
    {},
    { directory: (entries) => [...entries, entries[0]] }
  ),
  'sections that overlap': withSections(
    { notes: base().metadata },
    {
      directory: (entries) =>
        entries.map((entry) =>
          entry.name === 'notes'
            ? { ...entry, offset: entries[0].offset }
            : entry
        ),
    }
  ),
  'a section inside the header': withSections(
    { notes: Buffer.from('KNLOV4') },
    {
      directory: (entries) =>
        entries.map((entry) =>
          entry.name === 'notes' ? { ...entry, offset: 0 } : entry
        ),
    }
  ),
  'a section past the end': withEntry('manifest', ({ length }) => ({
    length: length + 1,
  })),
  'a negative length': withEntry('postings', () => ({ length: -1 })),
  'a required section it does not know': withSections(
    { notes: ['later'] },
    {
      directory: (entries) =>
        entries.map((entry) => ({ ...entry, required: true })),
    }
  ),
  'a section without a required flag': withEntry('chunks', () => ({
    required: undefined,
  })),
  'a section without a name': withSections({ '': 'x' }, {}),
  'no metadata': without('metadata'),
  'no lexicon': without('lexicon'),
  'no postings': without('postings'),
  'no chunks section': without('chunks'),
  'no manifest section': without('manifest'),
  'a manifest section that differs from the header': withSections(
    {},
    { headerManifest: Buffer.from('{"version":4,"sources":[ ]}') }
  ),
  'manifest version 3': withSections({ manifest: { version: 3, sources: [] } }),
  'a manifest without sources': withSections({ manifest: { version: 4 } }),
  'metadata version 3': withSections({
    metadata: { ...metadata(), version: 3 },
  }),
  'metadata that is not an object': withSections({ metadata: [4] }),
  'another block count': withSections({ metadata: metadata(2) }),
  'half a posting': withSections({ postings: Buffer.alloc(6) }),
  'chunks that are not a list': withSections({ chunks: { 0: chunk } }),
  'a chunk that is only text': withSections({ chunks: ['alpha beta'] }),
  'a chunk without text': withChunk({ text: undefined }),
  'a chunk whose source is a number': withChunk({ docId: 7 }),
  'a chunk with a negative length': withChunk({ len: -1 }),
  'a chunk with half a length': withChunk({ len: 1.5 }),
  'a chunk with a null length': withChunk({ len: null }),
  'a lexicon that is not a list': withSections({ lexicon: { alpha: 1 } }),
  'a lexicon entry with three items': withLexicon(['alpha', 1, 1]),
  'a term that is listed twice': withLexicon(['alpha', 1], ['alpha', 2]),
  'a term id that is used twice': withLexicon(['alpha', 1], ['beta', 1]),
  'term id 0': withLexicon(['alpha', 0]),
  'chunks that are not UTF-8': withSections({
    chunks: Buffer.from('[{"text":"\xe9"}]', 'latin1'),
  }),
  'chunks that are not JSON': withSections({
    chunks: Buffer.from('[{"text":"alpha beta","len":2},]'),
  }),
  'metadata followed by more text': withSections({
    metadata: Buffer.from(`${JSON.stringify(metadata())} {}`),
  }),
  'semantic vectors of another length': semantic({ dims: 3 }),
  'a semantic value that is not a byte': semantic({ vecs: [128, 0] }),
  'semantic scales of another length': semantic({ scales: [1, 2] }),
  'another semantic encoding': semantic({ encoding: 'float32' }),
  'a claim node without a label': claims({ nodes: [{ id: 'n' }] }),
  'another claim graph version': claims({ version: 2 }),
};

const cases = [];
for (const [name, bytes] of Object.entries(MOUNTED)) {
  const pack = await mountPack({ src: new Uint8Array(bytes) });
  const { docs, blocks, terms, avgBlockLen } = pack.meta.stats;
  cases.push({
    name,
    pack: bytes.toString('base64'),
    mounted: {
      stats: { docs, blocks, terms, avgBlockLen },
      lexicon: Object.fromEntries(pack.lexicon),
      postings: Array.from(pack.postings),
      blocks: pack.blocks,
      headings: pack.headings,
      docIds: pack.docIds,
      namespaces: pack.namespaces,
      blockTokenLens: pack.blockTokenLens,
    },
  });
}
for (const [name, bytes] of Object.entries(REFUSED)) {
  const reason = await mountPack({ src: new Uint8Array(bytes) }).then(
    () => {
      throw new Error(`TypeScript mounts "${name}".`);
    },
    (error) => error.message
  );
  cases.push({ name, pack: bytes.toString('base64'), refused: reason });
}

const file = new URL('v4-containers.json', import.meta.url);
const lines = cases.map((item) => JSON.stringify(item)).join(',\n');
const text = `{"cases":[\n${lines}\n]}\n`;
const check = process.argv.includes('--check');
if (!check) writeFileSync(file, text);
else if (readFileSync(file, 'utf8') !== text)
  throw new Error(
    'v4-containers.json is out of date. Run this script without --check.'
  );
console.log(`${check ? 'Checked' : 'Wrote'} ${cases.length} containers.`);
