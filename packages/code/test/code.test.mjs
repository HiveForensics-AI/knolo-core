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

test('large data exports leave neighbouring signatures and original ranges available', async () => {
  const dir = await mkdirTemp();
  const payload = '海'.repeat(6000);
  const source = [
    'export const lookup: Record<string, string> = {',
    '  plumkey: "' + payload + '",',
    '};',
    'export function findPlum(key: string) { return lookup[key]; }',
  ];
  await writeFile(path.join(dir, 'lookup.ts'), source.join('\n'));
  const pin = await code.buildCodeImage(dir);
  const result = await code.codeImageStructure('findPlum', dir);
  assert.equal(result.ok, true);
  assert.notEqual(result.truncated, true);
  assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  const [outline] = result.chunks;
  assert.match(outline.text, /export const lookup: Record<string, string>/);
  assert.match(outline.text, /export function findPlum\(key: string\)/);
  assert.doesNotMatch(outline.text, /海|return lookup/);
  assert.equal(result.receipt.packDigest, pin.packDigest);
  assert.equal(
    result.receipt.sourceDigest,
    'sha256-' +
      createHash('sha256')
        .update('lookup.ts\n' + outline.text)
        .digest('hex')
  );

  const hit = await code.codeImageQuery({
    root: dir,
    query: 'plumkey',
    type: 'export',
  });
  assert.equal(hit.ok, true);
  const [table] = hit.chunks;
  assert.equal(table.id, 'chunk/lookup.ts#L1-L3/export/lookup');
  const text = source.slice(0, 3).join('\n');
  const start = bytes(text.slice(0, text.indexOf(payload)));
  const part = await code.codeImageExpand({
    root: dir,
    chunkId: table.id,
    start,
    end: start + 6,
  });
  assert.equal(part.ok, true);
  assert.equal(part.chunks[0].text, '海海');
  assert.equal(
    part.receipt.sourceDigest,
    'sha256-' +
      createHash('sha256')
        .update('lookup.ts\n' + text)
        .digest('hex')
  );
  const fn = await code.codeImageExpand({
    root: dir,
    chunkId: 'chunk/lookup.ts#L4-L4/function/findPlum',
  });
  assert.equal(fn.chunks[0].text, source[3]);
});

test('large namespace exports retain grouped signatures and original member bytes', async () => {
  const dir = await mkdirTemp();
  const payload = '海'.repeat(6000);
  const member = 'export const data = "' + payload + '";';
  const source = [
    'export namespace Client {',
    '  export namespace V1 {',
    '    ' + member,
    '    export type Result = string;',
    '  }',
    '}',
    'export namespace Client.V2 {',
    '  export const data = 2;',
    '}',
    'export const version = 1;',
  ];
  await writeFile(path.join(dir, 'sdk.ts'), source.join('\n'));
  await code.buildCodeImage(dir);
  const result = await code.codeImageStructure('Client', dir);
  assert.equal(result.ok, true);
  assert.ok(bytes(JSON.stringify(result)) <= code.MAX_RESPONSE_BYTES);
  const expected = [...source];
  expected[2] = '    export const data = …;';
  assert.equal(
    result.chunks[0].text,
    ['file sdk.ts', ...expected, ''].join('\n')
  );
  const start = bytes(member.slice(0, member.indexOf(payload)));
  const part = await code.codeImageExpand({
    root: dir,
    chunkId: 'chunk/sdk.ts#L3-L3/export/data',
    start,
    end: start + 6,
  });
  assert.equal(part.ok, true);
  assert.equal(part.chunks[0].text, '海海');
});

test('structure keeps an exact-fit string export and compacts it one byte over the response limit', async () => {
  const dir = await mkdirTemp();
  // Exercise a two-digit structure block id in the receipt.
  await writeFile(
    path.join(dir, 'a.js'),
    Array.from({ length: 9 }, (_, i) => `export const v${i} = ${i};`).join('\n')
  );
  async function outline(length) {
    await writeFile(
      path.join(dir, 'data.js'),
      'export const banner = "' + 'x'.repeat(length) + '";'
    );
    await code.buildCodeImage(dir);
    return code.codeImageStructure('data.js', dir);
  }
  // Keep the estimate at four digits so every added ASCII byte costs one wire byte.
  const baseline = await outline(12000);
  const size =
    12000 + code.MAX_RESPONSE_BYTES - bytes(JSON.stringify(baseline));
  const full = await outline(size);
  assert.equal(full.receipt.blockId, 10);
  assert.equal(bytes(JSON.stringify(full)), code.MAX_RESPONSE_BYTES);
  assert.ok(full.chunks[0].text.includes('x'.repeat(size)));
  const over = await outline(size + 1);
  assert.notEqual(over.truncated, true);
  assert.match(over.chunks[0].text, /export const banner/);
  assert.doesNotMatch(over.chunks[0].text, /xxx/);
});

test('aggregate data and JSON escaping count towards the structure budget', async () => {
  const dir = await mkdirTemp();
  const data = 'a'.repeat(7000);
  await writeFile(
    path.join(dir, 'data.ts'),
    [
      'export const names = ["' +
        data +
        '"] as const, limit = 3, pending = [];',
      'export default `' + '"'.repeat(5200) + '`;',
      'export const read = () => names[0];',
    ].join('\n')
  );
  await code.buildCodeImage(dir);
  const result = await code.codeImageStructure('data.ts', dir);
  assert.notEqual(result.truncated, true);
  assert.match(result.chunks[0].text, /export const names = .* as const/);
  assert.match(result.chunks[0].text, /export const limit = 3/);
  assert.match(result.chunks[0].text, /export const pending = \[\]/);
  assert.match(result.chunks[0].text, /export default/);
  assert.match(result.chunks[0].text, /export const read = \(\) =>/);
  assert.doesNotMatch(result.chunks[0].text, /"{100}|a{100}/);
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

test('exported namespaces keep same-named SDK members in their own scopes', async () => {
  const dir = await mkdirTemp();
  const blocks = ['InvoiceEvents', 'ShippingEvents'].map((name, index) =>
    [
      `export namespace ${name} {`,
      '  export interface Created { id: string }',
      '  export function format(event: Created) {',
      `    return "${index}:" + event.id;`,
      '  }',
      '}',
    ].join('\n')
  );
  await writeFile(path.join(dir, 'sdk.ts'), blocks.join('\n'));
  const pin = await code.buildCodeImage(dir);
  const structure = await code.codeImageStructure('InvoiceEvents', dir);
  assert.equal(structure.ok, true);
  assert.equal(
    structure.chunks[0].text,
    [
      'file sdk.ts',
      'export namespace InvoiceEvents {',
      '  export interface Created { id: string }',
      '  export function format(event: Created)',
      '}',
      'export namespace ShippingEvents {',
      '  export interface Created { id: string }',
      '  export function format(event: Created)',
      '}',
      '',
    ].join('\n')
  );
  for (const [index, name] of ['InvoiceEvents', 'ShippingEvents'].entries()) {
    const result = await code.codeImageQuery({
      root: dir,
      query: name,
      type: 'export',
    });
    assert.equal(result.ok, true);
    assert.equal(result.receipt.verified, true);
    assert.deepEqual(
      result.chunks.map((chunk) => chunk.name),
      [name]
    );
    const [hit] = result.chunks;
    assert.equal(
      hit.id,
      `chunk/sdk.ts#L${index * 6 + 1}-L${index * 6 + 6}/export/${name}`
    );
    const expanded = await code.codeImageExpand({ root: dir, chunkId: hit.id });
    assert.equal(expanded.ok, true);
    assert.equal(expanded.receipt.packDigest, pin.packDigest);
    assert.equal(expanded.chunks[0].text, blocks[index]);
  }
  const members = await code.codeImageQuery({
    root: dir,
    query: 'format',
    type: 'function',
  });
  assert.equal(members.ok, true);
  assert.deepEqual(members.chunks.map((chunk) => chunk.id).sort(), [
    'chunk/sdk.ts#L3-L5/function/format',
    'chunk/sdk.ts#L9-L11/function/format',
  ]);
});

test('same-line namespaces preserve existing export IDs on collisions', async () => {
  const dir = await mkdirTemp();
  const member = 'export interface Billing { total: number }';
  const first = `export namespace Billing { ${member} }`;
  const second = 'export namespace Billing { export const rate = 1; }';
  await writeFile(path.join(dir, 'sdk.ts'), `${first} ${second}`);
  await code.buildCodeImage(dir);
  const id = 'chunk/sdk.ts#L1-L1/export/Billing';
  const hits = await code.codeImageQuery({
    root: dir,
    query: 'Billing',
    type: 'export',
  });
  assert.equal(hits.ok, true);
  assert.deepEqual(hits.chunks.map((chunk) => chunk.id).sort(), [
    id,
    `${id}-2`,
    `${id}-3`,
  ]);
  for (const [chunkId, text] of [
    [id, member],
    [`${id}-2`, first],
    [`${id}-3`, second],
  ]) {
    const expanded = await code.codeImageExpand({ root: dir, chunkId });
    assert.equal(expanded.ok, true);
    assert.equal(expanded.chunks[0].text, text);
  }
});

test('namespace nesting and merging preserve ordinary exports and ignore lookalikes', async () => {
  const dir = await mkdirTemp();
  const source = [
    "import type { Options } from './types';",
    '// export namespace Comment {}',
    'const example = "export namespace StringLiteral {}";',
    'declare module "external" {}',
    'namespace Local {}',
    'export namespace Client {',
    '  export namespace V1 {',
    '    export type Request = Options;',
    '  }',
    '}',
    'export namespace Client { export interface Metadata {} }',
    'export namespace Client.V2 { export const version = 2; }',
    'export type Result = string;',
    "export type { Options } from './types';",
    "export * as helpers from './helpers';",
  ].join('\n');
  await writeFile(path.join(dir, 'client.ts'), source);
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((chunk) => chunk.kind === 'export').map((chunk) => chunk.id),
    [
      'chunk/client.ts#L6-L10/export/Client',
      'chunk/client.ts#L7-L9/export/V1',
      'chunk/client.ts#L8-L8/export/Request',
      'chunk/client.ts#L11-L11/export/Client',
      'chunk/client.ts#L11-L11/export/Metadata',
      'chunk/client.ts#L12-L12/export/Client',
      'chunk/client.ts#L12-L12/export/version',
      'chunk/client.ts#L13-L13/export/Result',
      'chunk/client.ts#L14-L14/export/exports',
      'chunk/client.ts#L15-L15/export/exports',
    ]
  );
  assert.equal(
    chunks.find((chunk) => chunk.kind === 'structure').text,
    [
      'file client.ts',
      'export namespace Client {',
      '  export namespace V1 {',
      '    export type Request = Options;',
      '  }',
      '}',
      'export namespace Client {',
      '  export interface Metadata {}',
      '}',
      'export namespace Client.V2 {',
      '  export const version = 2;',
      '}',
      'export type Result = string;',
      "export type { Options } from './types';",
      "export * as helpers from './helpers';",
      '',
    ].join('\n')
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
  const [{ Client }, { InMemoryTransport }] = await Promise.all([
    import('@modelcontextprotocol/client'),
    import('@modelcontextprotocol/server'),
  ]);
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  const server = code.createCodeMcpServer();
  const client = new Client({ name: 'knolo-code-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    server.connect(serverTransport),
  ]);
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
