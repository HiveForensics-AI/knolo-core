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

test('structure member IDs expand from the pin, even for repeated names', async () => {
  const dir = await mkdirTemp();
  const file = path.join(dir, 'tasks.py');
  await writeFile(
    file,
    [
      'class Queue:',
      '    def run(self):',
      '        return "first-body"',
      'class Poller:',
      '    def run(self):',
      '        return "second-body"',
    ].join('\n')
  );
  await writeFile(path.join(dir, 'other.py'), 'def run(): pass\n');
  await code.buildCodeImage(dir);
  await writeFile(file, 'def changed(): pass\n');
  const outline = await code.codeImageStructure('tasks.py', dir);
  assert.equal(outline.chunks[0].kind, 'structure');
  const page = await code.codeImageStructure('tasks.py', dir, 0);
  assert.equal(page.ok, true);
  assert.equal(page.packDigest, outline.packDigest);
  assert.equal(page.receipt, undefined);
  assert.equal(page.nextMemberOffset, undefined);
  assert.deepEqual(
    page.chunks.map((c) => [c.name, c.start, c.end]),
    [
      ['Queue', 1, 3],
      ['run', 2, 3],
      ['Poller', 4, 6],
      ['run', 5, 6],
    ]
  );
  assert.ok(page.chunks.every((c) => c.text === '' && c.path === 'tasks.py'));
  assert.deepEqual(await code.codeImageStructure('Poller', dir, 0), page);
  assert.deepEqual(await code.codeImageStructure('tasks.py', dir), outline);
  const chunkId = page.chunks[3].id;
  const expanded = await code.codeImageExpand({ root: dir, chunkId });
  assert.equal(expanded.packDigest, page.packDigest);
  assert.equal(expanded.receipt.id, chunkId);
  assert.match(expanded.chunks[0].text, /second-body/);
  assert.doesNotMatch(expanded.chunks[0].text, /first-body|changed/);
  await code.buildCodeImage(dir);
  const changed = await code.codeImageStructure('tasks.py', dir, 0);
  assert.notEqual(changed.packDigest, page.packDigest);
  assert.deepEqual(
    changed.chunks.map((c) => c.name),
    ['changed']
  );
});

test('member pages retain distinct IDs for two accessors on one line', async () => {
  await checkAccessors('meter.ts');
});

test('a shortened duplicate ID keeps the full path on listing and expansion', async () => {
  await checkAccessors('m'.repeat(205) + '.ts');
});

async function checkAccessors(file) {
  const dir = await mkdirTemp();
  await writeFile(
    path.join(dir, file),
    'class Meter { get watts() { return 42; } set watts(n: number) { void n; } }'
  );
  await code.buildCodeImage(dir);
  const page = await code.codeImageStructure('Meter', dir, 0);
  assert.equal(page.chunks.length, 3);
  assert.ok(page.chunks.every((c) => c.path === file));
  const ids = page.chunks.filter((c) => c.kind === 'method').map((c) => c.id);
  assert.equal(new Set(ids).size, 2);
  const bodies = [];
  for (const chunkId of ids) {
    const expanded = await code.codeImageExpand({ root: dir, chunkId });
    assert.equal(expanded.receipt.id, chunkId);
    assert.equal(expanded.chunks[0].path, file);
    bodies.push(expanded.chunks[0].text.slice(0, 9));
  }
  assert.deepEqual(bodies.sort(), ['get watts', 'set watts']);
}

test('long files sharing an ID prefix expand their own accessors', async () => {
  const dir = await mkdirTemp();
  const prefix = 'r'.repeat(204);
  const files = [prefix + 'a.ts', prefix + 'b.ts'];
  for (const [i, file] of files.entries()) {
    await writeFile(
      path.join(dir, file),
      `class Meter { get watts() { return ${i}; } set watts(n: number) { void ${i}; } }`
    );
  }
  await code.buildCodeImage(dir);
  const seen = new Set();
  for (const [i, file] of files.entries()) {
    const page = await code.codeImageStructure(file, dir, 0);
    const members = page.chunks.filter((c) => c.kind === 'method');
    assert.equal(members.length, 2);
    for (const { id } of members) {
      assert.ok(!seen.has(id), 'member IDs must identify one block');
      seen.add(id);
      const out = await code.codeImageExpand({ root: dir, chunkId: id });
      assert.equal(out.chunks[0].path, file);
      assert.ok(out.chunks[0].text.includes(String(i)));
    }
  }
});

test('ambiguous IDs in an older pin require a rebuild, not a guessed block', async () => {
  const { buildPack, mountPackFromBuffer, packDigest } =
    await import('@knolo/core');
  const dir = await mkdirTemp();
  const file = 'old.ts';
  await writeFile(
    path.join(dir, file),
    'function one() {}\nfunction two() {}\n'
  );
  const pin = await code.buildCodeImage(dir);
  const id = 'chunk/shortened-2';
  const docs = (await code.scanWorkspace(dir)).map((chunk) => ({
    id: chunk.path,
    heading: code.headingFor(
      chunk.kind === 'structure' ? chunk : { ...chunk, id }
    ),
    namespace: chunk.kind,
    text: chunk.text,
  }));
  const bytes = await buildPack(docs, { format: 4, graph: { enabled: false } });
  pin.fileSha256 = code.sha256(bytes);
  pin.packDigest = packDigest(
    mountPackFromBuffer(Uint8Array.from(bytes).buffer)
  );
  await writeFile(path.join(dir, '.knolo', code.PACK_NAME), bytes);
  await writeFile(path.join(dir, '.knolo', code.PIN_NAME), JSON.stringify(pin));

  assert.equal((await code.codeImageStructure(file, dir)).ok, true);
  const list = await code.codeImageStructure(file, dir, 0);
  const expand = await code.codeImageExpand({ root: dir, chunkId: id });
  for (const result of [list, expand]) {
    assert.equal(result.ok, false);
    assert.equal(result.error, 'CODE_PACK_INVALID');
    assert.match(result.message, /rebuild/i);
  }
});

test('structure pages fit the byte budget and enumerate all members', async () => {
  const dir = await mkdirTemp();
  const file = 'résumé-東京.ts';
  const source = Array.from(
    { length: 168 },
    (_, i) => 'export function job' + i + '() { return "not-in-page"; }'
  );
  await writeFile(path.join(dir, file), source.join('\n'));
  const expected = (await code.scanWorkspace(dir))
    .filter((c) => c.kind !== 'structure')
    .map((c) => c.id);
  await code.buildCodeImage(dir);
  let offset = 0;
  const ids = [];
  do {
    const page = await code.codeImageStructure(file, dir, offset);
    assert.equal(page.ok, true);
    assert.ok(
      Buffer.byteLength(JSON.stringify(page)) <= code.MAX_RESPONSE_BYTES
    );
    assert.ok(page.chunks.length > 0);
    assert.ok(page.chunks.every((c) => c.text === ''));
    ids.push(...page.chunks.map((c) => c.id));
    offset = page.nextMemberOffset;
    if (offset !== undefined) assert.equal(offset, ids.length);
    assert.ok(ids.length <= expected.length);
  } while (offset !== undefined);
  assert.deepEqual(ids, expected);
  assert.equal(ids.length, 168);
  for (const bad of [null, '0', -1, -0, 0.5, NaN, Infinity, 169]) {
    const page = await code.codeImageStructure(file, dir, bad);
    assert.equal(page.ok, false);
    assert.equal(page.error, 'CODE_RANGE');
    assert.equal(page.chunks, undefined);
  }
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
  const members = await client.callTool({
    name: 'code_image_structure',
    arguments: { root: dir, pathOrSymbol: 'routes.ts', memberOffset: 0 },
  });
  const page = JSON.parse(members.content[0].text);
  const handler = page.chunks.find((c) => c.name === 'addRouteHandler');
  assert.equal(handler.text, '');
  assert.equal(handler.id, 'chunk/routes.ts#L10-L52/function/addRouteHandler');
  const read = await client.callTool({
    name: 'code_image_expand',
    arguments: { root: dir, chunkId: handler.id },
  });
  assert.equal(JSON.parse(read.content[0].text).receipt.id, handler.id);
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
  const list = spawnSync(
    process.execPath,
    [cliPath, 'structure', '--root', dir, '--member-offset', '0', 'routes.ts'],
    { encoding: 'utf8' }
  );
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(
    JSON.parse(list.stdout),
    await code.codeImageStructure('routes.ts', dir, 0)
  );
  assert.ok(
    JSON.parse(list.stdout).chunks.some((c) => c.name === 'addRouteHandler')
  );
  const bad = spawnSync(
    process.execPath,
    [
      cliPath,
      'structure',
      '--root',
      dir,
      'routes.ts',
      '--member-offset',
      '1.5',
    ],
    { encoding: 'utf8' }
  );
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).error, 'CODE_RANGE');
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
