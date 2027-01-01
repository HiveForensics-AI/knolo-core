import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

let networkCalls = 0;
function rejectNetwork() {
  networkCalls += 1;
  throw new Error('network disabled');
}
globalThis.fetch = rejectNetwork;
http.request = rejectNetwork;
http.get = rejectNetwork;
https.request = rejectNetwork;
https.get = rejectNetwork;

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const sampleDir = path.join(rootDir, 'examples/sample');
const cliPath = path.join(rootDir, 'bin/knolo-code.mjs');
const toolNames = [
  'code_image_build',
  'code_image_expand',
  'code_image_query',
  'code_image_status',
  'code_image_structure',
];

const code = await import('../dist/index.js');

function bytes(text) {
  return Buffer.byteLength(text, 'utf8');
}

async function tempSample() {
  const dir = await mkdirTemp();
  await cp(sampleDir, dir, { recursive: true });
  return dir;
}

async function mkdirTemp() {
  const dir = path.join(
    os.tmpdir(),
    `knolo-code-${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
  await mkdir(dir, { recursive: true });
  return dir;
}

test('sample structure is under 30 percent of the route file', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  await code.buildCodeImage(dir);
  const structure = await code.codeImageStructure('routes.ts', dir);
  assert.equal(structure.ok, true);
  const file = await readFile(path.join(dir, 'routes.ts'));
  const ratio =
    code.estimateTokens(structure.chunks[0].text) /
    code.estimateTokens(file.toString('utf8'));
  assert.ok(ratio < 0.3, `structure ratio ${ratio}`);
  assert.equal(structure.chunks[0].text.includes('return notes'), false);
});

test('builds are byte-identical and queries replay', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  const first = await code.buildCodeImage(dir);
  const packPath = path.join(dir, '.knolo/workspace.knolo');
  const firstBytes = await readFile(packPath);
  const second = await code.buildCodeImage(dir);
  const secondBytes = await readFile(packPath);
  assert.equal(Buffer.compare(firstBytes, secondBytes), 0);
  assert.equal(first.packDigest, second.packDigest);
  assert.equal(first.fileSha256, second.fileSha256);
  const left = await code.codeImageQuery({
    root: dir,
    query: 'addRouteHandler',
    topK: 5,
  });
  const right = await code.codeImageQuery({
    root: dir,
    query: 'addRouteHandler',
    topK: 5,
  });
  assert.equal(left.ok, true);
  assert.equal(JSON.stringify(left), JSON.stringify(right));
  assert.equal(left.receipt.version, 'receipt-v1');
  assert.equal(left.receipt.verified, true);
  assert.equal(typeof left.receipt.replayHash, 'string');
  const hit = left.chunks.find((chunk) => chunk.name === 'addRouteHandler');
  assert.ok(hit);
  const digest = createHash('sha256')
    .update(`${hit.path}\n${hit.text}`, 'utf8')
    .digest('hex');
  const receiptHit = left.receipt.hits.find(
    (entry) => entry.sourceDigest === `sha256-${digest}`
  );
  assert.ok(receiptHit);
  assert.equal(networkCalls, 0);
});

test('a route-handler lookup stays at least 60 percent smaller than the sources', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  await code.buildCodeImage(dir);
  const structure = await code.codeImageStructure('routes.ts', dir);
  const queried = await code.codeImageQuery({
    root: dir,
    query: 'addRouteHandler',
    topK: 5,
  });
  assert.equal(structure.ok, true);
  assert.equal(queried.ok, true);
  const names = new Set(['types.ts', 'store.ts', 'routes.ts', 'handler.ts']);
  let sourceBytes = 0;
  for (const name of names) {
    sourceBytes += (await readFile(path.join(dir, name))).byteLength;
  }
  const returned = [...structure.chunks, ...queried.chunks]
    .map((chunk) => chunk.text)
    .join('');
  const savings = 1 - bytes(returned) / sourceBytes;
  assert.ok(savings >= 0.6, `savings ${savings}`);
  console.log(`code-image fixture savings ${(savings * 100).toFixed(1)}%`);
});

test('a flipped pack byte returns no chunk text', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  await code.buildCodeImage(dir);
  const packPath = path.join(dir, '.knolo/workspace.knolo');
  const packed = await readFile(packPath);
  packed[20] ^= 0xff;
  await writeFile(packPath, packed);
  const result = await code.codeImageQuery({
    root: dir,
    query: 'addRouteHandler',
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'CODE_PIN_MISMATCH');
  assert.equal(JSON.stringify(result).includes('addRouteHandler'), false);
  assert.equal(JSON.stringify(result).includes('kept local note'), false);
});

test('a symlink outside the root is refused', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'local.ts'),
    'export function localOnly() { return 1; }\n'
  );
  const outside = path.join(os.tmpdir(), `knolo-code-outside-${Date.now()}.ts`);
  await writeFile(outside, 'export const leaked = 1;\n');
  await symlink(outside, path.join(dir, 'leak.ts'));
  await assert.rejects(code.buildCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PATH_ESCAPE');
    return true;
  });
});

test('oversized files and chunk caps fail closed', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'big.ts'), Buffer.alloc(256 * 1024 + 1, 10));
  await assert.rejects(code.buildCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_FILE_TOO_LARGE');
    return true;
  });
  await writeFile(path.join(dir, 'big.ts'), 'export const small = 1;\n');
  const functions = Array.from(
    { length: 201 },
    (_, index) => `export function f${index}() { return ${index}; }`
  ).join('\n');
  await writeFile(path.join(dir, 'many.ts'), `${functions}\n`);
  await assert.rejects(code.buildCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_TOO_MANY_CHUNKS');
    return true;
  });
});

test('python signatures omit function bodies', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'box.py'),
    [
      'def outer():',
      '    return 1',
      '',
      'class Box:',
      '    @staticmethod',
      '    def open(self):',
      '        return 1',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const kinds = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.kind}:${chunk.name}`)
    .sort();
  assert.deepEqual(kinds, ['class:Box', 'function:outer', 'method:open']);
  const structure = chunks.find((chunk) => chunk.kind === 'structure');
  assert.equal(structure.text.includes('return'), false);
  assert.equal(structure.text.includes('@staticmethod'), true);
  assert.equal(structure.text.includes('def open'), true);
});

test('python files indented with tabs keep their bodies', async () => {
  const dir = await mkdirTemp();
  await writeFile(
    path.join(dir, 'box.py'),
    [
      'class Box:',
      '\tdef open(self):',
      '\t\treturn "lid_hinge"',
      '',
      'def outer():',
      '\treturn "outer_value"',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const found = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.kind}:${chunk.name}`)
    .sort();
  assert.deepEqual(found, ['class:Box', 'function:outer', 'method:open']);
  const open = chunks.find((chunk) => chunk.name === 'open');
  assert.equal(open.text.includes('lid_hinge'), true);
  const outer = chunks.find((chunk) => chunk.name === 'outer');
  assert.equal(outer.text.includes('outer_value'), true);
});

test('python class scope survives blank lines', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'box.py'),
    [
      'class Box:',
      '',
      '    def open(self):',
      '        return 1',
      '',
      '    def close(self):',
      '        return 2',
      '',
      'def outer():',
      '    return 3',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const kinds = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.kind}:${chunk.name}`)
    .sort();
  assert.deepEqual(kinds, [
    'class:Box',
    'function:outer',
    'method:close',
    'method:open',
  ]);
});

test('python line ranges end at the last line of the block', async () => {
  const dir = await mkdirTemp();
  await writeFile(
    path.join(dir, 'app.py'),
    [
      'import os',
      '',
      '',
      'def load_config(path):',
      '    return os.path.join(path, "x")',
      '',
      '',
      'class Store:',
      '    def get(self, key):',
      '        return key',
      '',
      '    def put(self, key, value):',
      '        return value',
      '',
      '',
      'def main():',
      '    return load_config(".")',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const ranges = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.name} L${chunk.start}-L${chunk.end}`)
    .sort();
  assert.deepEqual(ranges, [
    'Store L8-L13',
    'get L9-L10',
    'load_config L4-L5',
    'main L16-L17',
    'put L12-L13',
  ]);
});

test('structure signatures omit class and arrow bodies', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'widget.ts'),
    [
      'export class Widget {',
      '  run() {',
      '    return "class-body-marker";',
      '  }',
      '  handler = () => {',
      '    return "field-arrow-marker";',
      '  };',
      '  static {',
      '    const hidden = "static-block-marker";',
      '    void hidden;',
      '  }',
      '}',
      'export const add = (value: number) => {',
      '  return "statement-arrow-marker";',
      '};',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const structure = chunks.find((chunk) => chunk.kind === 'structure');
  assert.equal(structure.text.includes('class-body-marker'), false);
  assert.equal(structure.text.includes('field-arrow-marker'), false);
  assert.equal(structure.text.includes('static-block-marker'), false);
  assert.equal(structure.text.includes('statement-arrow-marker'), false);
  assert.equal(structure.text.includes('class Widget'), true);
  assert.equal(structure.text.includes('run()'), true);
  assert.equal(structure.text.includes('export const add'), true);
  const classChunk = chunks.find((chunk) => chunk.kind === 'class');
  assert.equal(classChunk.text.includes('class-body-marker'), true);
});

test('a default arrow is searchable without its body in the structure', async () => {
  const dir = await mkdirTemp();
  const source = [
    'export default (label: string) => {',
    '  return label.trim() + "orchidstamp";',
    '};',
  ].join('\n');
  await writeFile(path.join(dir, 'label.ts'), source);
  await code.buildCodeImage(dir);
  const structure = await code.codeImageStructure('label.ts', dir);
  assert.equal(structure.ok, true);
  assert.match(structure.chunks[0].text, /export default \(label: string\) =>/);
  assert.doesNotMatch(structure.chunks[0].text, /orchidstamp/);
  const result = await code.codeImageQuery({
    root: dir,
    query: 'orchidstamp',
    type: 'function',
  });
  assert.equal(result.ok, true);
  assert.equal(result.receipt.verified, true);
  assert.equal(result.chunks.length, 1);
  const [hit] = result.chunks;
  assert.equal(hit.id, 'chunk/label.ts#L1-L3/function/default');
  assert.equal(hit.text, source);
});

test('export assignments keep their kind without duplicating declarations', async () => {
  const dir = await mkdirTemp();
  await writeFile(path.join(dir, 'a.mjs'), 'export default { color: "red" };');
  await writeFile(path.join(dir, 'b.ts'), 'export = (n: number) => n * 2;');
  await writeFile(path.join(dir, 'c.js'), 'export default function run() {}');
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((c) => c.kind !== 'structure').map((c) => c.id),
    [
      'chunk/a.mjs#L1-L1/export/default',
      'chunk/b.ts#L1-L1/function/exports',
      'chunk/c.js#L1-L1/function/run',
    ]
  );
});

test('a small exported function stays expandable beside a large sibling', async () => {
  const dir = await mkdirTemp();
  const tiny = 'lookup = (n: number) => "pearlmarker" + n';
  await writeFile(
    path.join(dir, 'pair.ts'),
    [
      'export const',
      '  ' + tiny + ',',
      '  render = () => "' + 'x'.repeat(code.MAX_RESPONSE_BYTES) + '";',
    ].join('\n')
  );

  const pin = await code.buildCodeImage(dir);
  const result = await code.codeImageQuery({
    root: dir,
    query: 'pearlmarker',
    type: 'function',
  });
  assert.equal(result.ok, true);
  assert.notEqual(result.truncated, true);
  assert.equal(result.receipt.verified, true);
  assert.deepEqual(
    result.chunks.map((chunk) => chunk.name),
    ['lookup']
  );
  const [hit] = result.chunks;
  assert.equal(hit.id, 'chunk/pair.ts#L2-L2/function/lookup');
  assert.equal(hit.text, tiny);
  const expanded = await code.codeImageExpand({ root: dir, chunkId: hit.id });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.chunks[0].text, tiny);
  assert.equal(expanded.receipt.packDigest, pin.packDigest);
  assert.equal(
    expanded.receipt.sourceDigest,
    'sha256-' +
      createHash('sha256')
        .update('pair.ts\n' + tiny)
        .digest('hex')
  );
});

async function connectCodeClient() {
  const [{ Client }, { InMemoryTransport }] = await Promise.all([
    import('@modelcontextprotocol/client'),
    import('@modelcontextprotocol/server'),
  ]);
  const server = code.createCodeMcpServer();
  const client = new Client({ name: 'knolo-code-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    server.connect(serverTransport),
  ]);
  return client;
}

test('MCP scopes an overload search to the requested file and kind', async (t) => {
  const dir = await mkdirTemp();
  const parser = [
    'export function sizeOf(x: string): number;',
    'export function sizeOf(x: Uint8Array): number;',
    'export function sizeOf(x: { length: number }) {',
    '  return x.length;',
    '}',
  ].join('\n');
  await writeFile(path.join(dir, 'parser.ts'), parser);
  await writeFile(
    path.join(dir, 'other.ts'),
    'export function copy(x: Uint8Array) { return new Uint8Array(x); }'
  );
  const client = await connectCodeClient();
  t.after(() => client.close());
  await code.buildCodeImage(dir);
  const scoped = await client.callTool({
    name: 'code_image_query',
    arguments: {
      root: dir,
      query: 'Uint8Array',
      type: 'function',
      path: 'parser.ts',
      topK: 1,
    },
  });
  assert.equal(scoped.isError, undefined);
  const result = JSON.parse(scoped.content[0].text);
  assert.equal(result.receipt.verified, true);
  assert.equal(result.chunks.length, 1);
  assert.equal(result.chunks[0].id, 'chunk/parser.ts#L1-L5/function/sizeOf');
  assert.equal(result.chunks[0].text, parser);
});

test('an overload-only search term expands to the implementation', async () => {
  const dir = await mkdirTemp();
  const api = [
    'export function read(x: Uint8Array): number;',
    "export function read(x: 'azure'): number;",
    '// This comment belongs to the source range, not the outline.',
    'export function read(x: Uint8Array | string) {',
    '  return x.length;',
    '}',
  ].join('\n');
  await writeFile(path.join(dir, 'api.ts'), api + '\n');
  const pin = await code.buildCodeImage(dir);
  const result = await code.codeImageQuery({
    root: dir,
    type: 'function',
    query: 'azure',
    topK: 1,
  });
  assert.equal(result.ok, true);
  assert.equal(result.receipt.verified, true);
  const [hit] = result.chunks;
  assert.equal(hit.id, 'chunk/api.ts#L1-L6/function/read');
  assert.equal(hit.text, api);
  const expanded = await code.codeImageExpand({ root: dir, chunkId: hit.id });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.chunks[0].text, hit.text);
  assert.equal(expanded.receipt.packDigest, pin.packDigest);
  const outline = await code.codeImageStructure('api.ts', dir);
  assert.equal(outline.ok, true);
  assert.equal(outline.chunks[0].text.match(/function read/g)?.length, 3);
  assert.doesNotMatch(outline.chunks[0].text, /return |comment/);
});

test('constructor and method overloads stay in their class and scope', async () => {
  const dir = await mkdirTemp();
  const lines = [
    'class Reader {',
    '  constructor(x: string);',
    '  constructor(x: string | number) {}',
    '  static read(x: string): string;',
    '  static read(x: string) { return x; }',
    '  read(x: number): number;',
    '  read(x: number) { return x; }',
    '}',
    'declare function read(x: string): string;',
    'declare function read(x: number): number;',
    'function other() {}',
  ];
  await writeFile(path.join(dir, 'reader.ts'), lines.join('\r\n'));
  const chunks = await code.scanWorkspace(dir);
  const calls = chunks.filter((c) => ['function', 'method'].includes(c.kind));
  assert.deepEqual(
    calls.map((c) => [c.name, c.start, c.end]),
    [
      ['constructor', 2, 3],
      ['read', 4, 5],
      ['read', 6, 7],
      ['read', 9, 9],
      ['read', 10, 10],
      ['other', 11, 11],
    ]
  );
  assert.equal(calls[1].text, lines.slice(3, 5).join('\r\n').trim());
});

test('overloads compare property keys before display-name sanitization', async () => {
  const dir = await mkdirTemp();
  const lines = [
    'class Stream {',
    "  'read'(x: string): number;",
    '  read(x: number): number;',
    "  ['read'](x: string | number) { return Number(x); }",
    '  write\\u0042yte(x: number): void;',
    '  writeByte(x: number) {}',
    '}',
    // Incomplete edits can leave a different method next to a signature.
    // Both keys below have the same display name in the scanned image.
    'class Editing {',
    "  'a-b'(x: string): void;",
    "  'a b'(x: string) {}",
    '  #work(x: number): void;',
    '  work(x: number) {}',
    '}',
  ];
  await writeFile(path.join(dir, 'stream.ts'), lines.join('\n'));
  const chunks = await code.scanWorkspace(dir);
  const methods = chunks.filter((c) => c.kind === 'method');
  assert.deepEqual(
    methods.map((c) => [c.start, c.end]),
    [
      [2, 4],
      [5, 6],
      [9, 9],
      [10, 10],
      [11, 11],
      [12, 12],
    ]
  );
  assert.equal(methods[0].name, 'read');
  assert.equal(methods[0].text, lines.slice(1, 4).join('\n').trim());
});

test('large gaps between overloads leave short implementations expandable', async () => {
  const dir = await mkdirTemp();
  const body = 'function load(n: number) { return n; }';
  await writeFile(
    path.join(dir, 'gap.ts'),
    ['function load(n: number): number;', '// ' + '測'.repeat(6000), body].join(
      '\n'
    )
  );
  const chunks = await code.scanWorkspace(dir);
  const fns = chunks.filter((c) => c.kind === 'function');
  assert.equal(fns.length, 2);
  assert.equal(fns[1].text, body);
});

test('a crowded overload query keeps the exact callable and its receipt', async () => {
  const dir = await mkdirTemp();
  const api = [
    'export function decodeFrame(x: string): number;',
    'export function decodeFrame(x: Uint8Array): number;',
    '// ' + '測'.repeat(3000),
    'export function decodeFrame(x: string | Uint8Array) { return x.length; }',
  ].join('\n');
  const other = [
    'function example() {',
    '  // ' + 'decodeFrame '.repeat(20) + '\\'.repeat(4000),
    '  return decodeFrame("abc");',
    '}',
  ].join('\n');
  await writeFile(path.join(dir, 'frames.ts'), [other, api].join('\n'));
  await code.buildCodeImage(dir);
  const input = { root: dir, query: 'decodeFrame' };
  const result = await code.codeImageQuery(input);
  assert.equal(result.ok, true);
  assert.equal(result.truncated, true);
  assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  const hit = result.chunks.find((c) => c.name === input.query);
  assert.equal(hit.text, api);
  assert.equal(result.receipt.verified, true);
  assert.equal(result.receipt.hits.length, result.chunks.length);
  const omitted = result.chunks.find((c) => c.name === 'example');
  assert.equal(omitted.text, '');
  const expanded = await code.codeImageExpand({
    root: dir,
    chunkId: omitted.id,
  });
  assert.equal(expanded.chunks[0].text, other);
  assert.equal(
    result.tokenEstimate,
    result.chunks.reduce((sum, c) => sum + code.estimateTokens(c.text), 0)
  );
  assert.equal(
    JSON.stringify(await code.codeImageQuery(input)),
    JSON.stringify(result)
  );
});

test('an oversized first hit cannot hide a later overload or its receipt', async () => {
  const dir = await mkdirTemp();
  const big = 'function read() {\n// ' + 'read plankton '.repeat(1500) + '\n}';
  const api = [
    'export function read(x: "plankton"): number;',
    'export function read(x: string) { return x.length; }',
  ].join('\n');
  await writeFile(path.join(dir, 'a.ts'), big);
  await writeFile(path.join(dir, 'b.ts'), api);
  await code.buildCodeImage(dir);
  for (const query of ['read', 'plankton']) {
    const result = await code.codeImageQuery({
      root: dir,
      query,
      type: 'function',
    });
    assert.equal(result.ok, true);
    assert.equal(result.truncated, true);
    assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
    assert.deepEqual(
      result.chunks.map((c) => c.path),
      ['a.ts', 'b.ts']
    );
    assert.deepEqual(
      result.chunks.map((c) => c.text),
      ['', api]
    );
    assert.equal(result.tokenEstimate, code.estimateTokens(api));
    assert.equal(result.receipt.verified, true);
    assert.equal(result.receipt.hits.length, 2);
  }
});

test('a crowded overload query matches the scanner spelling of a symbol', async () => {
  const dir = await mkdirTemp();
  const api = [
    'export function _read(x: string): number;',
    '// ' + '測'.repeat(2950),
    'export function _read(x: string | Uint8Array) { return x.length; }',
  ].join('\n');
  const caller =
    'function log() { /* ' + '_read '.repeat(20) + '\\'.repeat(4000) + ' */ }';
  await writeFile(path.join(dir, 'src.ts'), caller + '\n' + api);
  await code.buildCodeImage(dir);
  const result = await code.codeImageQuery({ root: dir, query: '_read' });
  assert.equal(result.truncated, true);
  assert.equal(result.chunks.find((c) => c.name === 'read').text, api);
  assert.equal(result.chunks.find((c) => c.name === 'log').text, '');
  assert.equal(result.receipt.verified, true);
  assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  assert.equal('symbol' in result, false);
});

test('overload queries distinguish declarations with the same image name', async () => {
  const dir = await mkdirTemp();
  const gap = '測'.repeat(2700);
  // Both implementations mention both names. Only one fits in the response.
  const overload = (name, other) =>
    [
      `export function ${name}(x: string): number;`,
      '// ' + gap,
      `export function ${name}(x: string) { return x ? ${other}("") : 0; }`,
    ].join('\n');
  const plain = overload('read', '_read');
  const prefixed = overload('_read', 'read');
  await writeFile(path.join(dir, 'src.ts'), plain + '\n' + prefixed);
  await code.buildCodeImage(dir);
  for (const [query, expected] of [
    ['read', plain],
    ['_read', prefixed],
  ]) {
    const result = await code.codeImageQuery({
      root: dir,
      query,
      type: 'function',
    });
    assert.equal(result.truncated, true);
    assert.deepEqual(
      result.chunks.map((c) => c.name),
      ['read', 'read']
    );
    assert.deepEqual(
      result.chunks.map((c) => c.text).filter(Boolean),
      [expected],
      query
    );
    assert.equal(result.receipt.verified, true);
    assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  }
});

test('ambiguous headings use the pinned declaration, even after a file edit', async () => {
  const dir = await mkdirTemp();
  const a = '甲'.repeat(2700);
  const b = '乙'.repeat(2700);
  const cases = [
    [
      'methods.ts',
      '#read',
      `class C { read() { return "${a}"; }\n#read() { return "${b}"; } }`,
    ],
    [
      'exports.ts',
      '_read',
      `export const read = () => "${a}",\n_read = () => "${b}";`,
    ],
    [
      'defs.py',
      '_read',
      `def read():\n    return "${a}"\n@trace\ndef _read():\n    return "${b}"`,
    ],
  ];
  for (const [file, , source] of cases)
    await writeFile(path.join(dir, file), source);
  await code.buildCodeImage(dir);
  for (const [file, query] of cases) {
    await writeFile(path.join(dir, file), '');
    const type = file === 'methods.ts' ? 'method' : 'function';
    const result = await code.codeImageQuery({
      root: dir,
      path: file,
      type,
      query,
    });
    assert.equal(result.truncated, true, file);
    assert.equal(result.chunks.length, 2, file);
    assert.ok(
      result.chunks.some((c) => c.text.includes(b)),
      file
    );
    assert.equal(result.receipt.verified, true);
  }
});

test('a type-only overload query keeps a callable implementation visible', async () => {
  const dir = await mkdirTemp();
  const signatures = Array.from(
    { length: 65 },
    (_, i) =>
      `export function measure(x: "case_${i}", source: PulseEmitter): number;`
  );
  const implementation = [
    ...signatures,
    '// ' + 'a'.repeat(6500),
    'export function measure(x: string, source: unknown) { return x.length; }',
  ].join('\n');
  const api = 'export interface PulseEmitter { start(): void; }';
  await writeFile(path.join(dir, 'measure.ts'), api + '\n' + implementation);
  await code.buildCodeImage(dir);
  const result = await code.codeImageQuery({
    root: dir,
    query: 'PulseEmitter',
  });
  assert.equal(result.ok, true);
  assert.equal(result.truncated, true);
  assert.equal(result.receipt.verified, true);
  assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  const get = (kind) => result.chunks.find((c) => c.kind === kind);
  assert.equal(get('export').text, api);
  assert.equal(get('function').text, implementation);
  const outline = get('structure');
  assert.equal(outline.text, '');
  const expanded = await code.codeImageExpand({
    root: dir,
    chunkId: outline.id,
  });
  assert.equal(expanded.ok, true);
  assert.match(expanded.chunks[0].text, /PulseEmitter/);

  // A higher-ranked function can be too large even on its own. Its
  // presence must not let the outline displace the next implementation.
  await writeFile(
    path.join(dir, 'oversized.ts'),
    'function overloadHelp() {\n // ' + 'PulseEmitter '.repeat(1550) + '\n}'
  );
  await code.buildCodeImage(dir);
  const crowded = await code.codeImageQuery({
    root: dir,
    query: 'PulseEmitter',
  });
  assert.equal(crowded.ok, true);
  const firstFunction = crowded.chunks.find((c) => c.kind === 'function');
  assert.equal(firstFunction.name, 'overloadHelp');
  assert.equal(firstFunction.text, '');
  const hit = crowded.chunks.find((c) => c.id === get('function').id);
  assert.equal(hit.text, implementation);
  assert.equal(crowded.receipt.verified, true);
  assert.ok(bytes(JSON.stringify(crowded)) <= code.MAX_RESPONSE_BYTES);
});

test('mixed JavaScript exports retain individual ranges and signatures', async () => {
  const dir = await mkdirTemp();
  const source = [
    'export let mode = 2,',
    '  Parser = class {',
    '    parse() { return "hiddenbody"; }',
    '  },',
    '  nameOf = function (x) { return x.name; };',
    'export const solo = 3;',
  ].join('\n');
  await writeFile(path.join(dir, 'mixed.mjs'), source);
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks
      .filter((chunk) => chunk.kind !== 'structure')
      .map((chunk) => chunk.id),
    [
      'chunk/mixed.mjs#L2-L4/class/Parser',
      'chunk/mixed.mjs#L3-L3/method/parse',
      'chunk/mixed.mjs#L5-L5/function/nameOf',
      'chunk/mixed.mjs#L1-L1/export/mode',
      'chunk/mixed.mjs#L6-L6/export/solo',
    ]
  );
  const skeleton = chunks.find((chunk) => chunk.kind === 'structure').text;
  assert.equal(skeleton.match(/mode = 2/g)?.length, 1);
  assert.match(skeleton, /export let nameOf = function/);
  assert.doesNotMatch(skeleton, /hiddenbody|return x.name/);
  assert.equal(
    chunks.find((c) => c.name === 'solo').text,
    'export const solo = 3;'
  );
});

test('jsx files are scanned', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'view.jsx'),
    ['export function View() {', '  return "jsx-body-marker";', '}', ''].join(
      '\n'
    )
  );
  const chunks = await code.scanWorkspace(dir);
  const kinds = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.kind}:${chunk.name}`);
  assert.deepEqual(kinds, ['function:View']);
  const structure = chunks.find((chunk) => chunk.kind === 'structure');
  assert.equal(structure.text.includes('jsx-body-marker'), false);
  assert.equal(structure.text.includes('function View'), true);
});

test('expand returns one verified range', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  await code.buildCodeImage(dir);
  const queried = await code.codeImageQuery({
    root: dir,
    query: 'addRouteHandler',
    topK: 5,
  });
  const hit = queried.chunks.find((chunk) => chunk.name === 'addRouteHandler');
  const expanded = await code.codeImageExpand({
    root: dir,
    chunkId: hit.id,
    start: 0,
    end: 6,
  });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.chunks.length, 1);
  assert.equal(expanded.chunks[0].text, 'export');
  assert.equal(expanded.receipt.version, 'code-image-block-v1');
  assert.equal(expanded.receipt.packDigest, queried.packDigest);
});

test('mcp lists the code tools and answers one query', async () => {
  const dir = await tempSample();
  const client = await connectCodeClient();
  const listed = await client.listTools();
  assert.deepEqual(
    listed.tools.map((tool) => tool.name).sort(),
    [...toolNames].sort()
  );
  const built = await client.callTool({
    name: 'code_image_build',
    arguments: { root: dir },
  });
  assert.equal(built.isError, undefined);
  const queried = await client.callTool({
    name: 'code_image_query',
    arguments: { root: dir, query: 'addRouteHandler', topK: 5 },
  });
  const body = JSON.parse(queried.content[0].text);
  assert.equal(body.ok, true);
  assert.equal(body.receipt.version, 'receipt-v1');
  assert.ok(body.chunks.some((chunk) => chunk.name === 'addRouteHandler'));
  await client.close();
});

test('cli build and query print the same receipt version', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  const built = spawnSync(process.execPath, [cliPath, 'build', '--root', dir], {
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stderr);
  const queried = spawnSync(
    process.execPath,
    [cliPath, 'query', '--root', dir, 'addRouteHandler'],
    { encoding: 'utf8' }
  );
  assert.equal(queried.status, 0, queried.stderr);
  const body = JSON.parse(queried.stdout);
  assert.equal(body.ok, true);
  assert.equal(body.receipt.version, 'receipt-v1');
});

test('plugin validate runs when grok is installed', () => {
  const grok = spawnSync('grok', ['plugin', 'validate', 'plugins/knolo-code'], {
    cwd: path.resolve(rootDir, '../..'),
    encoding: 'utf8',
  });
  if (grok.error && grok.error.code === 'ENOENT') {
    console.log('grok plugin validate skipped');
    return;
  }
  assert.equal(grok.status, 0, grok.stderr || grok.stdout);
});

test('dotdot-prefixed files and internal symlinks under symlinked roots scan cleanly, while broken symlinks fail closed', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, '..notes.ts'),
    'export function dotdotHelper() { return 42; }\n'
  );
  await writeFile(
    path.join(dir, 'local.ts'),
    'export function localOnly() { return 1; }\n'
  );

  // Legitimate ..-prefixed filename must not be misclassified as a parent escape.
  const chunks = await code.scanWorkspace(dir);
  assert.ok(chunks.some((chunk) => chunk.name === 'dotdotHelper'));

  // Internal symlink reached via a symlinked workspace root must not falsely throw CODE_PATH_ESCAPE.
  const aliasRoot = `${dir}-alias`;
  try {
    await symlink(path.join(dir, 'local.ts'), path.join(dir, 'local-link.ts'));
    await symlink(dir, aliasRoot);
  } catch (error) {
    if (error && (error.code === 'EPERM' || error.code === 'EACCES')) return;
    throw error;
  }
  const viaAlias = await code.scanWorkspace(aliasRoot);
  assert.ok(viaAlias.some((chunk) => chunk.name === 'localOnly'));

  // A dangling symlink must fail closed with CODE_PATH_ESCAPE rather than raw ENOENT.
  await symlink(
    path.join(dir, 'missing-target.ts'),
    path.join(dir, 'broken.ts')
  );
  await assert.rejects(code.scanWorkspace(dir), (error) => {
    assert.equal(error.code, 'CODE_PATH_ESCAPE');
    return true;
  });
});

test('object-literal methods and accessors inside class bodies are not indexed as class methods', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'service.ts'),
    [
      'export class Service {',
      '  config = {',
      '    get flag() {',
      '      return true;',
      '    },',
      '    build() {',
      '      return 1;',
      '    },',
      '  };',
      '',
      '  createHandler() {',
      '    return {',
      '      get ready() {',
      '        return true;',
      '      },',
      '      set ready(_v: boolean) {},',
      '      handle() {',
      '        return 2;',
      '      },',
      '    };',
      '  }',
      '}',
      '',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const methods = chunks
    .filter((chunk) => chunk.kind === 'method')
    .map((chunk) => chunk.name);
  assert.deepEqual(methods, ['createHandler']);
});

test('class expressions and their methods are indexed without object-literal methods', async () => {
  const dir = await mkdirTemp();
  await writeFile(
    path.join(dir, 'expr.ts'),
    [
      'export const Service = (class {',
      '  config = { build() { return "obj-marker"; } };',
      '  static { void { fake() { return "static-marker"; } }; }',
      '  run() { return { handle() { return "service-run-marker"; } }; }',
      '} as any);',
      'export const Checked = class { check() { return 1; } } satisfies object;',
      'const Local = class { compute() { return "local-marker"; } } as any;',
      'const Alias = class Named { get ready() { return true; } };',
      'class Outer { Inner = class { nested() { return 2; } }; }',
      'const holder = { Held: class { hold() { return 3; } } };',
      'export default (class { ping() { return "default-ping-marker"; } } as any);',
      'void Local; void Alias; void Outer; void holder;',
    ].join('\n')
  );
  const chunks = await code.scanWorkspace(dir);
  const nonStructure = chunks
    .filter((chunk) => chunk.kind !== 'structure')
    .map((chunk) => `${chunk.kind}:${chunk.name}`)
    .sort();
  assert.deepEqual(nonStructure, [
    ...['class:Checked', 'class:Held', 'class:Inner', 'class:Local'],
    ...['class:Named', 'class:Outer', 'class:Service', 'class:default'],
    ...['method:check', 'method:compute', 'method:hold', 'method:nested'],
    ...['method:ping', 'method:ready', 'method:run'],
  ]);
  const structure = chunks.find((chunk) => chunk.kind === 'structure');
  assert.equal(structure.text.includes('service-run-marker'), false);
  assert.equal(structure.text.includes('static-marker'), false);
  assert.equal(structure.text.includes('default-ping-marker'), false);
});

test('loadCodeImage rejects malformed pin digests or empty chunkers and concurrent builds stay atomic', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'sample.ts'),
    'export function add(a: number, b: number) { return a + b; }\n'
  );
  const [pinA, pinB] = await Promise.all([
    code.buildCodeImage(dir),
    code.buildCodeImage(dir),
  ]);
  assert.equal(pinA.fileSha256, pinB.fileSha256);
  assert.equal(pinA.packDigest, pinB.packDigest);

  const pinPath = path.join(dir, '.knolo', code.PIN_NAME);
  const badDigestPin = { ...pinA, fileSha256: 'not-a-digest' };
  await writeFile(pinPath, JSON.stringify(badDigestPin), 'utf8');
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PIN_MISMATCH');
    return true;
  });

  const emptyChunkersPin = { ...pinA, chunkers: [] };
  await writeFile(pinPath, JSON.stringify(emptyChunkersPin), 'utf8');
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PIN_MISMATCH');
    return true;
  });

  const blankChunkerPin = { ...pinA, chunkers: ['   '] };
  await writeFile(pinPath, JSON.stringify(blankChunkerPin), 'utf8');
  await assert.rejects(code.loadCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_PIN_MISMATCH');
    return true;
  });
});
