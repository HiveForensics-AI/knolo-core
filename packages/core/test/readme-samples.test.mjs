import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const packageDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const readmes = ['README.md', 'DOCS.md', '../../README.md'];
// A sample may use a name that the text around it introduces, such as `docs`.
const PLACEHOLDER_CODES = new Set([2304, 2552, 18004]);

/** TypeScript samples that import @knolo/core and no other package. */
function readSamples(readme) {
  const text = readFileSync(path.join(packageDir, readme), 'utf8');
  const samples = [];
  for (const match of text.matchAll(/^```ts\r?\n([\s\S]*?)^```/gm)) {
    const imports = [...match[1].matchAll(/ from ['"]([^'"]+)['"]/g)];
    if (!imports.length) continue;
    if (!imports.every(([, name]) => /^@knolo\/core(\/|$)/.test(name)))
      continue;
    const line = text.slice(0, match.index).split('\n').length + 1;
    samples.push({ line, code: `${match[1]}\nexport {};\n` });
  }
  return samples;
}

function typeCheck(samples) {
  const options = {
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  // The files exist only in memory. Inside the package, `@knolo/core` is its own build.
  const files = new Map(
    samples.map((sample) => [
      path.join(packageDir, `readme-line-${sample.line}.mts`),
      sample,
    ])
  );
  const find = (file) => files.get(path.normalize(file));
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (file) => Boolean(find(file)) || fileExists(file);
  host.readFile = (file) => find(file)?.code ?? readFile(file);
  host.getSourceFile = (file, ...rest) => {
    const sample = find(file);
    if (!sample) return getSourceFile(file, ...rest);
    return ts.createSourceFile(file, sample.code, options.target, true);
  };
  const program = ts.createProgram([...files.keys()], options, host);
  return [...files].flatMap(([file, { line }]) => {
    const source = program.getSourceFile(file);
    return ts
      .getPreEmitDiagnostics(program, source)
      .filter(({ code }) => !PLACEHOLDER_CODES.has(code))
      .map(({ start, messageText }) => {
        const offset = source.getLineAndCharacterOfPosition(start).line;
        const text = ts.flattenDiagnosticMessageText(messageText, ' ');
        return `line ${line + offset}: ${text}`;
      });
  });
}

for (const readme of readmes) {
  test(`the @knolo/core samples in ${readme} type-check`, () => {
    const samples = readSamples(readme);
    assert.ok(samples.length > 0);
    assert.deepEqual(typeCheck(samples), []);
  });
}

test('the minimal example in DOCS.md finds its own documents', () => {
  const sample = readSamples('DOCS.md').find(({ code }) =>
    code.includes('const patch = makeContextPatch(hits')
  );
  // Run inside the package, so that `@knolo/core` is its own build.
  const child = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `${sample.code}\nconsole.log(JSON.stringify([hits.map((hit) => hit.source), patch.snippets.length]));`,
    ],
    { cwd: packageDir, encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [['guide'], 1]);
});
