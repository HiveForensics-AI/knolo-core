import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAIN_TSX_PATH = path.resolve(
  __dirname,
  '../templates/icp-knowledge-canister/frontend/src/main.tsx'
);
const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadTranspiledMain(mockDoc) {
  const source = fs.readFileSync(MAIN_TSX_PATH, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: 'main.tsx',
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      strict: true,
      esModuleInterop: true,
    },
  });
  assert.deepEqual(transpiled.diagnostics ?? [], []);

  const createdRoots = [];
  const renderedElements = [];
  const fakeApp = function App() {
    return null;
  };
  const reactDomClientMock = {
    __esModule: true,
    default: {
      createRoot(container) {
        createdRoots.push(container);
        return {
          render(element) {
            renderedElements.push(element);
          },
        };
      },
    },
  };
  const jsxMock = {
    jsx(type, props) {
      return { type, props: props ?? {} };
    },
  };
  const moduleObj = { exports: {} };
  const fakeRequire = (specifier) => {
    if (specifier === 'react-dom/client') return reactDomClientMock;
    if (specifier === 'react/jsx-runtime') return jsxMock;
    if (specifier === './App') return { __esModule: true, default: fakeApp };
    throw new Error(`Unexpected import: ${specifier}`);
  };

  const runner = new Function(
    'require',
    'exports',
    'module',
    'document',
    transpiled.outputText
  );
  runner(fakeRequire, moduleObj.exports, moduleObj, mockDoc);
  return {
    exports: moduleObj.exports,
    createdRoots,
    renderedElements,
    fakeApp,
  };
}

test('main.tsx mounts App when #root exists and throws explicit error when #root is missing', () => {
  const fakeNode = { id: 'root' };
  const autoMounted = loadTranspiledMain({
    getElementById(id) {
      return id === 'root' ? fakeNode : null;
    },
  });
  assert.equal(autoMounted.createdRoots.length, 1);
  assert.equal(autoMounted.createdRoots[0], fakeNode);
  assert.equal(autoMounted.renderedElements.length, 1);
  assert.equal(autoMounted.renderedElements[0].type, autoMounted.fakeApp);

  // When document is absent (non-DOM import), loading module does not crash,
  // and mountKnoloApp fails closed when #root is missing.
  const noDom = loadTranspiledMain(undefined);
  assert.equal(noDom.createdRoots.length, 0);
  assert.throws(
    () =>
      noDom.exports.mountKnoloApp({
        getElementById() {
          return null;
        },
      }),
    /Missing #root container element/
  );
  assert.equal(noDom.createdRoots.length, 0);
});
