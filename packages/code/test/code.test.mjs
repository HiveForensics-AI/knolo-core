import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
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

test('a file that cannot be indexed is left out and named', async () => {
  const dir = await mkdirTemp();
  await writeFile(
    path.join(dir, 'app.ts'),
    'export function startServer() { return 1; }\n'
  );
  await writeFile(path.join(dir, 'big.ts'), Buffer.alloc(256 * 1024 + 1, 10));
  await writeFile(
    path.join(dir, 'latin1.py'),
    Buffer.from([0x23, 0x20, 0xe9, 0x0a])
  );
  const functions = Array.from(
    { length: 201 },
    (_, index) => `export function f${index}() { return ${index}; }`
  ).join('\n');
  await writeFile(path.join(dir, 'many.ts'), `${functions}\n`);
  const skipped = [
    { path: 'big.ts', error: 'CODE_FILE_TOO_LARGE' },
    { path: 'latin1.py', error: 'CODE_INVALID_UTF8' },
    { path: 'many.ts', error: 'CODE_TOO_MANY_CHUNKS' },
  ];

  const built = await code.codeImageBuild(dir);
  assert.equal(built.ok, true);
  assert.deepEqual(built.skipped, skipped);
  assert.equal(built.skippedCount, 3);

  const status = await code.codeImageStatus(dir);
  assert.deepEqual(status.skipped, skipped);
  assert.equal(status.skippedCount, 3);

  const found = await code.codeImageQuery({ root: dir, query: 'startServer' });
  assert.ok(found.chunks.some((chunk) => chunk.path === 'app.ts'));
  const { pack } = await code.loadCodeImage(dir);
  assert.deepEqual([...new Set(pack.docIds)], ['app.ts']);

  const missing = await code.codeImageStructure('many.ts', dir);
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'CODE_NOT_FOUND');
  assert.match(missing.message, /many\.ts was left out.*CODE_TOO_MANY_CHUNKS/);
});

test('an image without skipped files does not mention them', async () => {
  const dir = await tempSample();
  const built = await code.codeImageBuild(dir);
  assert.equal('skipped' in built, false);
  assert.equal('skippedCount' in built, false);
  assert.equal('skipped' in (await code.loadCodeImage(dir)).pin, false);
});

test('a long list of skipped files is cut and still counted', async () => {
  const dir = await mkdirTemp();
  await writeFile(path.join(dir, 'app.ts'), 'export const ready = 1;\n');
  for (let index = 0; index < 120; index += 1) {
    const name = `${String(index).padStart(3, '0')}-${'n'.repeat(150)}.py`;
    await writeFile(path.join(dir, name), Buffer.from([0xff]));
  }
  const built = await code.codeImageBuild(dir);
  assert.equal(built.skippedCount, 120);
  assert.ok(built.skipped.length > 0 && built.skipped.length < 120);
  assert.ok(bytes(JSON.stringify(built)) <= code.MAX_RESPONSE_BYTES);
});

test('a pin with a malformed skipped list is refused', async () => {
  const dir = await tempSample();
  await code.buildCodeImage(dir);
  const file = path.join(dir, '.knolo/workspace.pin.json');
  const pin = JSON.parse(await readFile(file, 'utf8'));
  for (const skipped of [
    null,
    {},
    ['a.ts'],
    [{ path: 'a.ts' }],
    [{ path: 1, error: 'X' }],
  ]) {
    await writeFile(file, JSON.stringify({ ...pin, skipped }));
    await assert.rejects(code.loadCodeImage(dir), {
      code: 'CODE_PIN_MISMATCH',
    });
  }
});

test('a build fails when no file can be indexed', async () => {
  const dir = await mkdirTemp();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'big.ts'), Buffer.alloc(256 * 1024 + 1, 10));
  await assert.rejects(code.buildCodeImage(dir), (error) => {
    assert.equal(error.code, 'CODE_FILE_TOO_LARGE');
    return true;
  });
  await rm(path.join(dir, 'big.ts'));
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

async function chunksOf(file, lines) {
  const root = await mkdirTemp();
  await writeFile(path.join(root, file), lines.join('\n'));
  const chunks = await code.scanWorkspace(root);
  return {
    items: chunks.filter((chunk) => chunk.kind !== 'structure'),
    structure: chunks.find((chunk) => chunk.kind === 'structure').text,
  };
}

const places = (items) =>
  items
    .map((item) => `${item.kind} ${item.name} ${item.start}-${item.end}`)
    .sort();

test('rust items keep their kinds, line ranges, and doc comments', async () => {
  const { items, structure } = await chunksOf('lib.rs', [
    '//! Crate docs.', // 1
    'use std::fmt;',
    '',
    '/// A cached page.',
    '#[derive(Debug, Clone)]', // 5
    'pub struct Page<T> {',
    '    pub body: T,',
    '}',
    '',
    'impl<T: fmt::Debug> fmt::Display for Page<T> {', // 10
    "    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {",
    '        write!(f, "{:?}", self.body)',
    '    }',
    '}',
    '', // 15
    'pub trait Store {',
    '    /// Read one page.',
    '    fn read(&self, key: &str) -> Option<Page<u8>>;',
    '    fn has(&self, key: &str) -> bool { self.read(key).is_some() }',
    '}', // 20
    '',
    'pub enum Mode { Fast, Slow }',
    'pub(crate) const LIMIT: usize = { 4 * 2 };',
    'const PRIVATE: u8 = 1;',
    'pub type Pages = Vec<Page<u8>>;', // 25
    'mod inner {',
    '    pub async unsafe fn load() {}',
    '}',
    'macro_rules! page { ($n:ident) => { fn $n() {} fn not_an_item() {} }; }',
    'extern "C" { fn c_read(len: usize) -> i32; }', // 30
  ]);
  assert.deepEqual(places(items), [
    'class Mode 22-22',
    'class Page 10-14',
    'class Page 4-8',
    'class Store 16-20',
    'export LIMIT 23-23',
    'export Pages 25-25',
    'function c_read 30-30',
    'function load 27-27',
    'function page 29-29',
    'method fmt 11-13',
    'method has 19-19',
    'method read 17-18',
  ]);
  const page = items.find((item) => item.start === 4);
  assert.ok(page.text.startsWith('/// A cached page.\n#[derive('));
  assert.ok(page.text.endsWith('pub body: T,\n}'));
  assert.match(structure, /^pub struct Page<T> \{$/m);
  assert.match(structure, /^impl<T: fmt::Debug> fmt::Display for Page<T> \{$/m);
  assert.match(structure, /fn has\(&self, key: &str\) -> bool$/m);
  assert.doesNotMatch(structure, /write!|is_some|Read one page|not_an_item/);
});

test('rust braces in strings, chars, comments, and const generics do not end an item', async () => {
  const { items } = await chunksOf('lib.rs', [
    "pub fn tricky<'a, const N: usize>(x: &'a str) -> Wrap<{ N + 1 }>", // 1
    'where',
    '    [(); { N }]: Sized,',
    '{',
    '    let a = "} // \\" {"; // }', // 5
    '    let b = r##"} "# fn fake() {} "##;',
    "    let c = ['}', '\\'', '\\u{7d}', b'{' as char];",
    "    /* } /* nested } */ } */ let r#type = 'x';",
    '    fn nested() {}',
    '    Wrap', // 10
    '}',
    'pub fn r#match() {}',
  ]);
  assert.deepEqual(places(items), [
    'function match 12-12',
    'function nested 9-9',
    'function tricky 1-11',
  ]);
});

test('rust names the type of an impl block', async () => {
  const headers = {
    'impl Page {}': 'Page',
    "impl<'a, F> Run for &'a mut store::Page<F> where F: for<'b> Fn(&'b u8) -> u8 {}":
      'Page',
    'impl<T: Fn() -> u8> dyn Handler<T> {}': 'Handler',
    'unsafe impl<T> Send for [T] {}': 'T',
    'impl !Sync for Page {}': 'Page',
  };
  for (const [header, name] of Object.entries(headers)) {
    const { items } = await chunksOf('lib.rs', [header]);
    assert.deepEqual(places(items), [`class ${name} 1-1`], header);
  }
});

test('rust doc comments follow inner attributes, and a const block can hold items', async () => {
  const { items } = await chunksOf('lib.rs', [
    '#![allow(dead_code)]', // 1
    '/// Not the crate, but the type.',
    'pub type Id = u64;',
    'const _: () = {',
    '    fn check<T: Send>() {}', // 5
    '    impl Sealed for Id { fn seal() {} }',
    '};',
    'interface! {', // 8
    '    fn first(),',
    '}',
  ]);
  assert.deepEqual(places(items), [
    'class Id 6-6',
    'export Id 2-3',
    'function check 5-5',
    'function first 9-9',
    'method seal 6-6',
  ]);
});

test('a cargo build directory is left out', async () => {
  const root = await mkdirTemp();
  const tag = 'Signature: 8a477f597d28d172789f06886806bc55\n';
  for (const [directory, file] of [
    ['target', 'generated.rs'],
    ['src/target', 'aim.rs'],
  ]) {
    await mkdir(path.join(root, directory), { recursive: true });
    await writeFile(path.join(root, directory, file), 'pub fn found() {}\n');
  }
  await writeFile(path.join(root, 'target/CACHEDIR.TAG'), tag);
  const chunks = await code.scanWorkspace(root);
  assert.deepEqual(
    [...new Set(chunks.map((chunk) => chunk.path))],
    ['src/target/aim.rs']
  );
});

test('go declarations keep their kinds, line ranges, and doc comments', async () => {
  const { items, structure } = await chunksOf('cache.go', [
    'package cache // import "example.com/cache"', // 1
    'import "io"',
    '',
    '// Not a doc comment, because a blank line follows.',
    '', // 5
    '// Page is a cached page.',
    '//go:generate stringer',
    'type Page[T any] struct {',
    '\tBody T `json:"body"` // }',
    '}', // 10
    '',
    'type (',
    '\t// Store reads pages.',
    '\tStore interface {',
    '\t\tRead(key string) (*Page[int], error)', // 15
    '\t}',
    '\tstate int',
    '\tPages = []Page[int]',
    ')',
    '', // 20
    'const (',
    '\tsmall = iota',
    '\tLarge',
    ')',
    'const hidden = 1', // 25
    'var ErrFull, errOther = io.EOF,',
    '\tio.ErrUnexpectedEOF',
    '',
    '// Read returns one page.',
    'func (p *Page[T]) Read(b []byte) (n int, err error) {', // 30
    '\ttype local struct{}',
    '\treturn copy(b, "} func Fake() {"), nil',
    '}',
    'func New(f func() struct{}) interface{ Close() error } { return nil }',
    'func asm(x int) map[string]interface{}', // 35
    'func Map[K comparable, V interface{ ~int | ~string }](',
    '\tm map[K]V,',
    ') chan struct{} {',
    "\tif c := '{'; c == '\\'' { return nil }",
    '\treturn nil /* } */', // 40
    '}',
    'const Usage = `usage:',
    '\tcache <dir>',
    '`',
    'type Row [4]int', // 45
    'type List[T any] = []T',
  ]);
  assert.deepEqual(places(items), [
    'class Page 6-10',
    'class Row 45-45',
    'class Store 13-16',
    'class state 17-17',
    'export ErrFull 26-27',
    'export Large 21-24',
    'export List 46-46',
    'export Pages 18-18',
    'export Usage 42-44',
    'function Map 36-41',
    'function New 34-34',
    'function asm 35-35',
    'method Read 29-33',
  ]);
  const page = items.find((item) => item.name === 'Page');
  assert.ok(page.text.startsWith('// Page is a cached page.\n'));
  assert.match(structure, /^type Page\[T any\] struct \{$/m);
  assert.match(structure, /^type Store interface \{$/m);
  assert.match(
    structure,
    /^func \(p \*Page\[T\]\) Read\(b \[\]byte\) \(n int, err error\)$/m
  );
  assert.match(
    structure,
    /^func New\(f func\(\) struct\{\}\) interface\{ Close\(\) error \}$/m
  );
  assert.doesNotMatch(structure, /Store reads|local|Fake|return/);
});

test('go code in a vendor directory is left out', async () => {
  const root = await mkdirTemp();
  for (const directory of ['vendor/example.com/x', 'shop/vendor']) {
    await mkdir(path.join(root, directory), { recursive: true });
    await writeFile(
      path.join(root, directory, 'x.go'),
      'package x\n\nfunc Find() {}\n'
    );
  }
  await writeFile(
    path.join(root, 'vendor/modules.txt'),
    '# example.com/x v1\n'
  );
  const chunks = await code.scanWorkspace(root);
  assert.deepEqual(
    [...new Set(chunks.map((chunk) => chunk.path))],
    ['shop/vendor/x.go']
  );
});

test('java declarations keep their kinds, line ranges, and doc comments', async () => {
  const { items, structure } = await chunksOf('Cart.java', [
    'package shop;', // 1
    'import java.util.*;',
    '',
    '/** Holds the items. */',
    '@Entity(name = "}") // the table', // 5
    'public final class Cart<T extends Item> implements Iterable<T> {',
    '    static final int[] SIZES = { 1, 2 }, NONE = {};',
    '    private final Comparator<T> order = new Comparator<>() {',
    '        public int compare(T a, T b) { return 0; }',
    '    };', // 10
    "    char open = '{', quote = '\\'';",
    '    static { check("Cart"); }',
    '',
    '    /** Makes an empty cart. */',
    '    // Used by the tests.', // 15
    '    public Cart() {}',
    '',
    '    /* Not a doc comment. */',
    '    @Override',
    '    public @Nullable(when = { 1 }) Map<String, T> find(String key) throws Missing {', // 20
    '        class Local { void inner() {} }',
    '        return null; // }',
    '    }',
    '    abstract <R> R[] map(Function<? super T, R> by);',
    '    String help() { return """', // 25
    '        "Use" \\""" }',
    '        """; }',
    '',
    '    enum Status {',
    '        OPEN { boolean done() { return false; } }, PAID(1);', // 30
    '        Status(int... code) {}',
    '    }',
    '}',
    '',
    'record Price(int cents, @Min(0) int tax) {', // 35
    '    Price { check(cents); }',
    '}',
    '@interface Route {',
    '    String[] value() default { "/" };',
    '}', // 40
    '/// Finds things.',
    '/// Fast.',
    'sealed interface Finder permits A, B { default int limit() { return 5; } }',
  ]);
  assert.deepEqual(places(items), [
    'class Cart 4-33',
    'class Finder 41-43',
    'class Price 35-37',
    'class Route 38-40',
    'class Status 29-32',
    'method Cart 14-16',
    'method Price 36-36',
    'method Status 31-31',
    'method find 19-23',
    'method help 25-27',
    'method limit 43-43',
    'method map 24-24',
    'method value 39-39',
  ]);
  assert.match(structure, /^public Cart\(\)$/m);
  assert.match(structure, /^ {8}OPEN , PAID\(1\);$/m);
  assert.match(
    structure,
    /^ {4}abstract <R> R\[\] map\(Function<\? super T, R> by\);$/m
  );
  assert.match(structure, /^ {4}enum Status \{$/m);
  assert.match(
    structure,
    /^ {4}private final Comparator<T> order = new Comparator<>\(\) ;$/m
  );
  assert.doesNotMatch(structure, /return|Holds|compare\(|Local|check/);
});

test('c# declarations keep their kinds, line ranges, and doc comments', async () => {
  const { items, structure } = await chunksOf('Cart.cs', [
    'using System;', // 1
    '[assembly: CLSCompliant(true)]',
    'namespace Shop',
    '{',
    '    /// <summary>Holds the items.</summary>', // 5
    '    [Table("}")] // the table',
    '    public sealed class Cart<T>(int size) : List<T>(size), IDisposable where T : new()',
    '    {',
    "        private readonly (int, char)[] _marks = { (1, '}'), (2, '\\'') };",
    '        public string Name { get; init; } = "cart";', // 10
    '        Func<int, int> twice = (x) => { return x * 2; };',
    '        public const string Path = @"C:\\", Help = $"{{ {Quote("}")} {size:0\'}\'}";',
    '',
    '        /// <summary>The number of items.</summary>',
    '        public int Total', // 15
    '        {',
    '            get { return total; }',
    '            private set => total = value;',
    '        }',
    '        public event EventHandler Changed { add { } remove { } }', // 20
    '        public T this[int index] => items[index];',
    '        public static bool operator <(Cart<T> a, Cart<T> b) => false;',
    '        public static explicit operator string(Cart<T> cart) => cart.Name;',
    '        static Cart() { }',
    '        ~Cart() => Close();', // 25
    '',
    '        [Obsolete("use Find"), Route("/{id}")]',
    '        public async Task<(T item, int at)> @get<K>([NotNull] K key, Func<K, bool> by = null)',
    '            where K : struct, IEquatable<K>',
    '        {', // 30
    '            int Local(int a) { return a; }',
    '            var help = $$"""',
    '                "}" { {{Local(1) switch { 1 => "}", _ => """x""" }}} """";',
    '            return default; // }',
    '        }', // 35
    '        void IDisposable.Dispose() { }',
    '        (int, int) Pair() => (1, 2);',
    '        protected abstract void Close();',
    '',
    '        enum Status { Open, Paid = 1 << 2 }', // 40
    '    }',
    '',
    '    public record Price(int Cents, string Currency = "{");',
    '    readonly ref struct Row { public fixed byte Data[8]; }',
    '    public delegate Task<bool> Check<in T>(T item);', // 45
    '    static class Extensions',
    '    {',
    '        extension<T>(Cart<T> cart) { public bool IsEmpty => cart.Total == 0; }',
    '    }',
    '}', // 50
  ]);
  assert.deepEqual(places(items), [
    'class Cart 5-41',
    'class Check 45-45',
    'class Extensions 46-49',
    'class Price 43-43',
    'class Row 44-44',
    'class Status 40-40',
    'method Cart 24-24',
    'method Cart 25-25',
    'method Changed 20-20',
    'method Close 38-38',
    'method Dispose 36-36',
    'method IsEmpty 48-48',
    'method Pair 37-37',
    'method Total 14-19',
    'method get 27-35',
    'method operator 22-22',
    'method operator 23-23',
    'method this 21-21',
  ]);
  assert.match(
    structure,
    /^ {8}public string Name \{ get; init; \} = "cart";$/m
  );
  assert.match(structure, /^ {8}Func<int, int> twice = \(x\) => ;$/m);
  assert.match(structure, /^public int Total$/m);
  assert.match(structure, /^ {8}enum Status \{ Open, Paid = 1 << 2 \}$/m);
  assert.doesNotMatch(structure, /return|Holds|Local|total|items\[index\]/);
});

test('c# code under #if keeps its brackets in order', async () => {
  const { items } = await chunksOf('Client.cs', [
    '#region It\'s the "client', // 1
    '#if NET',
    'public class Client(int size)',
    '#else',
    'public class Client', // 5
    '#endif',
    '{',
    '#if NET',
    '    void Send(Span<byte> data) { }',
    '    void Close() { }', // 10
    '#elif LEGACY',
    '    void Send(byte[] data) { }',
    '#endif',
    '#if NET',
    '    void Open(int port) {', // 15
    '#else',
    '    void Open() {',
    '#endif',
    '#if false',
    '        never { closed', // 20
    '#endif',
    '    }',
    '    int Port =>',
    '#if NET',
    '        Read(1);', // 25
    '#else',
    '        Find(2);',
    '#endif',
    '}',
    '#endregion', // 30
  ]);
  assert.deepEqual(places(items), [
    'class Client 3-29',
    'method Close 10-10',
    'method Open 15-22',
    'method Port 23-25',
    'method Send 12-12',
    'method Send 9-9',
  ]);
});

test('c# files with top-level statements keep their functions', async () => {
  const { items } = await chunksOf('Program.cs', [
    'using var host = Host.Create(args);', // 1
    'foreach (var item in items) { Print(item); }',
    'if (items.Count == 0) { return; } else { Print(1); }',
    'await foreach (var item in Read()) { }',
    'app.MapGet("/", async (int id) => { await Find(id); });', // 5
    'static async Task<int> Find(int id)',
    '{',
    '    return id;',
    '}',
    'void Print(object item) => Console.WriteLine(item);', // 10
    'class Item { int Id() => 1; }',
  ]);
  assert.deepEqual(places(items), [
    'class Item 11-11',
    'function Find 6-9',
    'function Print 10-10',
    'method Id 11-11',
  ]);
});

test('c# code that nuget generated in obj is left out', async () => {
  const root = await mkdirTemp();
  const source = 'class A { }\n';
  for (const directory of ['app/obj', 'game/obj']) {
    await mkdir(path.join(root, directory), { recursive: true });
    await writeFile(path.join(root, directory, 'A.cs'), source);
  }
  await writeFile(path.join(root, 'app/obj/project.assets.json'), '{}');
  const chunks = await code.scanWorkspace(root);
  assert.deepEqual(
    chunks.filter(({ kind }) => kind === 'class').map(({ path }) => path),
    ['game/obj/A.cs']
  );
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
