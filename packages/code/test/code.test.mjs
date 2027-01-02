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

test('Python package exports keep their names and source range', async () => {
  const dir = await mkdirTemp();
  const lines = [
    'from .client import Client, connect',
    '',
    '__all__ = [',
    '    "Client",  # public class',
    "    'connect',",
    ']',
    'def helper():',
    '    return 42',
  ];
  await writeFile(path.join(dir, '__init__.py'), lines.join('\r\n'));
  const chunks = await code.scanWorkspace(dir);
  const exports = chunks.filter((chunk) => chunk.kind === 'export');
  assert.equal(exports.length, 1);
  assert.equal(exports[0].id, 'chunk/__init__.py#L3-L6/export/exports');
  assert.equal(exports[0].text, lines.slice(2, 6).join('\n'));
  const structure = chunks.find((chunk) => chunk.kind === 'structure');
  assert.equal(exports[0].signature, `__all__ = ["Client", 'connect']`);
  assert.ok(structure.text.includes(exports[0].signature));
  assert.doesNotMatch(structure.text, /public class|return 42/u);
  assert.match(structure.text, /def helper/u);
});

test('Python annotated exports survive outline, query and expansion', async () => {
  const root = await mkdirTemp();
  const file = '__init__.py';
  const lines = [
    'from .events import Listener, subscribe',
    '__all__: list[str] = [',
    '    "Listener",  # public entry point',
    '    "subscribe",',
    ']',
  ];
  await writeFile(path.join(root, file), lines.join('\r\n'));
  await code.buildCodeImage(root);
  const outline = await code.codeImageStructure(file, root);
  assert.equal(outline.ok, true);
  assert.equal(
    outline.chunks[0].text.trim(),
    'file __init__.py\n__all__ = ["Listener", "subscribe"]'
  );
  const result = await code.codeImageQuery({
    root,
    query: 'subscribe',
    type: 'export',
  });
  assert.equal(result.ok, true);
  assert.equal(result.receipt.verified, true);
  const chunkId = 'chunk/__init__.py#L2-L5/export/exports';
  assert.deepEqual(
    result.chunks.map((c) => c.id),
    [chunkId]
  );
  const expanded = await code.codeImageExpand({ root, chunkId });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.chunks[0].text, lines.slice(1).join('\n'));
});

test('Python export lists distinguish empty literals from computed values', async () => {
  const dir = await mkdirTemp();
  const lines = [
    '__all__ = []',
    '__all__: typing.List[str] = []',
    '__all__ = ()',
    '__all__: tuple[str, ...] = ("Client",)',
    '__all__: Final[list[str]] = ["start"]',
    '__all__: typing.Final[Tuple[str, ...]] = ("stop",)',
    '__all__: list [str | bytes] = ["read"]',
    '__all__: list[str] = ["ignored"] + extra',
    '__all__: list[str]  # example = ["ignored"]',
    '__all__: list[str] = [item for item in items]',
    '__all__ += ["ignored"]',
    '__all__extra = ["ignored"]',
    '__all__: list[str]] = ["ignored"]',
    '__all__: Final[list[str] = ["ignored"]',
  ];
  await writeFile(path.join(dir, 'exports.py'), lines.join('\n'));
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((c) => c.kind === 'export').map((c) => c.signature),
    [
      '__all__ = []',
      '__all__ = []',
      '__all__ = ()',
      '__all__ = ("Client",)',
      '__all__ = ["start"]',
      '__all__ = ("stop",)',
      '__all__ = ["read"]',
    ]
  );
});

test('Python export tuples can omit parentheses but still need a comma', async () => {
  const dir = await mkdirTemp();
  const lines = [
    '__all__ = "to_thread",  # singleton',
    "__all__ = 'run', 'stop'",
    '__all__ = "just_a_string"',
    '__all__ = "first", other',
    '__all__ = "first", *others',
    '__all__ = "first", "second" + suffix',
  ];
  await writeFile(path.join(dir, 'tasks.py'), lines.join('\n'));
  const exports = (await code.scanWorkspace(dir)).filter(
    (c) => c.kind === 'export'
  );
  assert.deepEqual(
    exports.map((c) => c.text),
    lines.slice(0, 2)
  );
  assert.deepEqual(
    exports.map((c) => c.signature),
    ['__all__ = "to_thread",', "__all__ = 'run', 'stop'"]
  );
});

test('Python export tuples distinguish a singleton from a string', async () => {
  const dir = await mkdirTemp();
  await writeFile(path.join(dir, 'single.py'), '__all__ = ("Client",)\n');
  await writeFile(path.join(dir, 'string.py'), '__all__ = ("Client")\n');
  await writeFile(path.join(dir, 'pair.py'), "__all__=('read', 'write')\n");
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((c) => c.kind === 'export').map((c) => c.path),
    ['pair.py', 'single.py']
  );
});

test('Python export scanning skips examples and computed lists', async () => {
  const dir = await mkdirTemp();
  const lines = [
    '"""Example:',
    '__all__ = ["example"]',
    '"""',
    'class Model:',
    '    __all__ = ["field"]',
    '__all__ = ["base"] + extra',
    '__all__ = [name for name in items]',
    '__all__ = get_names()',
    '__all__ = ["one" "two"]',
    '__all__ = ["real"]  # trailing comment',
  ];
  await writeFile(path.join(dir, 'api.py'), lines.join('\n'));
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((c) => c.kind === 'export').map((c) => c.start),
    [10]
  );
});

test('Python keyword arguments do not declare package exports', async () => {
  const dir = await mkdirTemp();
  const lines = [
    'options = [dict(',
    '    note=")]",  # )]',
    '__all__ = ["option"]',
    ')]',
    '__all__ = ["visible"]',
  ];
  await writeFile(path.join(dir, 'options.py'), lines.join('\n'));
  const chunks = await code.scanWorkspace(dir);
  assert.deepEqual(
    chunks.filter((c) => c.kind === 'export').map((c) => c.start),
    [5]
  );
});

test('unfinished Python export lists preserve later functions', async () => {
  const dir = await mkdirTemp();
  const lines = ['__all__ = [', '    "lost",', 'def saved():', '    pass'];
  await writeFile(path.join(dir, 'partial.py'), lines.join('\n'));
  const chunks = await code.scanWorkspace(dir);
  assert.equal(
    chunks.some((chunk) => chunk.kind === 'export'),
    false
  );
  assert.equal(chunks.find((chunk) => chunk.name === 'saved').start, 3);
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

test('Python type aliases keep short outlines and expand the full declaration', async () => {
  const root = await mkdirTemp();
  const lines = [
    'from typing import Literal, TypeAlias',
    'type Parcel[T] = tuple[T, int]',
    'DeliveryWindow: TypeAlias = (',
    '    tuple[int, int]  # start; end',
    '    | Literal["after; ] hours"]',
    ')',
    'def ship():',
    '    return 1',
  ];
  await writeFile(path.join(root, 'windows.py'), lines.join('\r\n'));
  const pin = await code.buildCodeImage(root);
  const outline = await code.codeImageStructure('Parcel', root);
  assert.equal(outline.ok, true);
  assert.match(
    outline.chunks[0].text,
    /type Parcel\[T\]\nDeliveryWindow: TypeAlias/u
  );
  assert.doesNotMatch(outline.chunks[0].text, /tuple|start and end|after/u);
  const found = await code.codeImageQuery({
    root,
    query: 'DeliveryWindow',
    type: 'export',
  });
  assert.equal(found.ok, true);
  assert.equal(found.receipt.verified, true);
  const [hit] = found.chunks;
  assert.equal(hit.id, 'chunk/windows.py#L3-L6/export/DeliveryWindow');
  const expanded = await code.codeImageExpand({ root, chunkId: hit.id });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.receipt.packDigest, pin.packDigest);
  assert.equal(expanded.chunks[0].text, lines.slice(2, 6).join('\n'));
});

test('Python type aliases require an explicit module-level declaration', async () => {
  const root = await mkdirTemp();
  const lines = [
    '"""',
    'type Example = str',
    'ExampleTwo: TypeAlias = bool',
    '"""',
    'import typing, typing_extensions',
    'type = int',
    'Response = list[str]',
    'value: int = 1',
    'class Holder:',
    '    Local: TypeAlias = bytes',
    'type First = int; type Second = str',
    'Mixed: TypeAlias = int; unrelated = 1',
    'type Sizes = tuple[int, ...] \\',
    '    | None',
    '_Keys: typing.TypeAlias = list[str]',
    'Choice: typing_extensions.TypeAlias = int | str',
    'type Group[T: tuple[int, str]] = list[T]',
    '__all__ = ["Choice"]',
  ];
  await writeFile(path.join(root, 'scope.py'), lines.join('\n'));
  const chunks = await code.scanWorkspace(root);
  assert.deepEqual(
    chunks.filter((c) => c.kind === 'export').map((c) => c.name),
    ['Sizes', '_Keys', 'Choice', 'Group', 'exports']
  );
  const sizes = chunks.find((c) => c.name === 'Sizes');
  assert.deepEqual([sizes.start, sizes.end], [13, 14]);
  assert.equal(sizes.text, lines.slice(12, 14).join('\n'));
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

test('cli rejects unknown options, wrong-subcommand flags, duplicate flags, missing values, bad ints, and stray positionals', async () => {
  const dir = await tempSample();
  await mkdir(dir, { recursive: true });
  await cp(sampleDir, dir, { recursive: true });
  const runCli = (args) =>
    spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });

  // Build once so valid commands have a workspace image.
  const built = runCli(['build', '--root', dir]);
  assert.equal(built.status, 0, built.stderr);

  // Unknown option on build / query.
  const unknownOpt = runCli(['build', '--root', dir, '--bogus']);
  assert.equal(unknownOpt.status, 1);
  assert.equal(JSON.parse(unknownOpt.stdout).error, 'CODE_QUERY');

  // Flag from another subcommand (e.g. --top-k on build, --start on query).
  const crossFlag = runCli(['build', '--root', dir, '--top-k', '3']);
  assert.equal(crossFlag.status, 1);
  assert.equal(JSON.parse(crossFlag.stdout).error, 'CODE_QUERY');

  const crossFlagQuery = runCli([
    'query',
    '--root',
    dir,
    '--start',
    '0',
    'verify',
  ]);
  assert.equal(crossFlagQuery.status, 1);
  assert.equal(JSON.parse(crossFlagQuery.stdout).error, 'CODE_QUERY');

  // Duplicate option.
  const dupFlag = runCli(['status', '--root', dir, '--root', dir]);
  assert.equal(dupFlag.status, 1);
  assert.equal(JSON.parse(dupFlag.stdout).error, 'CODE_QUERY');

  // Missing option value (at end of argv or followed by another flag).
  const missingEnd = runCli(['status', '--root']);
  assert.equal(missingEnd.status, 1);
  assert.equal(JSON.parse(missingEnd.stdout).error, 'CODE_QUERY');

  const missingBeforeFlag = runCli([
    'query',
    '--root',
    '--top-k',
    '2',
    'verify',
  ]);
  assert.equal(missingBeforeFlag.status, 1);
  assert.equal(JSON.parse(missingBeforeFlag.stdout).error, 'CODE_QUERY');

  // Non-decimal integer values like "1e1", "0x5", " 2 ", or negative numbers fail closed.
  const sciTopK = runCli(['query', '--root', dir, '--top-k', '1e1', 'verify']);
  assert.equal(sciTopK.status, 1);
  assert.equal(JSON.parse(sciTopK.stdout).error, 'CODE_QUERY');

  const negStart = runCli(['expand', '--root', dir, '--start=-1', 'chunk-id']);
  assert.equal(negStart.status, 1);
  assert.equal(JSON.parse(negStart.stdout).error, 'CODE_QUERY');

  // Stray positional arguments on build, status, structure, expand, and mcp.
  for (const args of [
    ['build', '--root', dir, 'extra'],
    ['status', '--root', dir, 'extra'],
    ['structure', '--root', dir, 'route.ts', 'extra'],
    ['expand', '--root', dir, 'chunk-1', 'extra'],
    ['mcp', 'extra'],
    ['mcp', '--root', dir],
  ]) {
    const res = runCli(args);
    assert.equal(res.status, 1, `expected failure for ${args.join(' ')}`);
    assert.equal(JSON.parse(res.stdout).error, 'CODE_QUERY');
  }

  // Prototype-named unknown command (e.g. constructor / toString) fails cleanly.
  const protoCmd = runCli(['constructor']);
  assert.equal(protoCmd.status, 1);
  assert.equal(JSON.parse(protoCmd.stdout).error, 'CODE_QUERY');

  // --help still prints usage and exits 0; -- still allows hyphenated query terms; --flag=value works.
  const helpRes = runCli(['--help']);
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stderr, /knolo-code <command>/);

  const eqFlag = runCli([
    'query',
    `--root=${dir}`,
    '--top-k=2',
    '--',
    'addRouteHandler',
  ]);
  assert.equal(eqFlag.status, 0, eqFlag.stderr || eqFlag.stdout);
  const eqJson = JSON.parse(eqFlag.stdout);
  assert.equal(eqJson.ok, true);
  assert.ok(eqJson.chunks.some((chunk) => chunk.name === 'addRouteHandler'));
});
