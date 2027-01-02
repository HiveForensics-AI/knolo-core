import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));
const consumer = path.join(here, 'consumer.mts');
const source = `
import * as core from '../dist/index.js';
import * as node from '../dist/node.js';
declare const request: core.KnowledgeSyncRequestV1;
declare const pair: { privateKey: Parameters<typeof crypto.subtle.sign>[1] };
export const signed = core.signKnowledgeSyncRequestWithEd25519(request, pair.privateKey, crypto);
// @ts-expect-error A string is not a key.
export const rejected = core.signKnowledgeSyncRequestWithEd25519(request, 'key');
export { node };
`;

function check(lib) {
  const options = {
    lib,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
    skipLibCheck: false,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    typeRoots: [path.join(here, '../../../node_modules/@types')],
    types: ['node'],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  const isConsumer = (file) => path.resolve(file) === consumer;
  host.fileExists = (file) => isConsumer(file) || fileExists.call(host, file);
  host.readFile = (file) =>
    isConsumer(file) ? source : readFile.call(host, file);
  host.getSourceFile = (file, ...rest) =>
    isConsumer(file)
      ? ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true)
      : getSourceFile.call(host, file, ...rest);
  const program = ts.createProgram([consumer], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .filter(({ file }) => !file?.fileName.includes('/node_modules/'))
    .map(({ file, messageText }) => {
      const text = ts.flattenDiagnosticMessageText(messageText, ' ');
      return `${file ? path.basename(file.fileName) : 'options'}: ${text}`;
    });
}

test('the declarations compile in a Node project without the DOM library', () => {
  assert.deepEqual(check(['lib.es2022.d.ts']), []);
});

test('the declarations compile with the DOM library', () => {
  assert.deepEqual(check(['lib.es2022.d.ts', 'lib.dom.d.ts']), []);
});
