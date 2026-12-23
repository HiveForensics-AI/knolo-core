import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_TSX_PATH = path.resolve(
  __dirname,
  '../templates/icp-knowledge-canister/frontend/src/App.tsx'
);
const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadTranspiledApp(actorImpl) {
  const source = fs.readFileSync(APP_TSX_PATH, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: 'App.tsx',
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

  const states = [];
  const refs = [];
  const cleanups = [];
  let stateIndex = 0;
  let refIndex = 0;
  let effectRunCount = 0;
  let pendingEffects = [];
  let tree = null;

  const reactMock = {
    useState(initial) {
      const idx = stateIndex++;
      if (!(idx in states)) {
        states[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (next) => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
    useRef(initial) {
      const idx = refIndex++;
      if (!(idx in refs)) {
        refs[idx] = { current: initial };
      }
      return refs[idx];
    },
    useEffect(fn) {
      if (effectRunCount === 0) {
        pendingEffects.push(fn);
      }
    },
  };

  const jsxMock = {
    jsx(type, props, key) {
      return { type, props: props ?? {}, key };
    },
    jsxs(type, props, key) {
      return { type, props: props ?? {}, key };
    },
  };

  const canisterMock = {
    getClientConfig: () => ({
      canisterId: 'rrkah-fqaaa-aaaaa-aaaaq-cai',
      host: 'http://127.0.0.1:4943',
      network: 'local',
    }),
    getKnoloActor: async () => actorImpl,
  };

  const moduleObj = { exports: {} };
  const fakeRequire = (specifier) => {
    if (specifier === 'react') return reactMock;
    if (specifier === 'react/jsx-runtime') return jsxMock;
    if (specifier === './canister') return canisterMock;
    if (specifier === './app.css') return {};
    throw new Error(`Unexpected import: ${specifier}`);
  };

  const fn = new Function('require', 'exports', 'module', transpiled.outputText);
  fn(fakeRequire, moduleObj.exports, moduleObj);

  function render() {
    stateIndex = 0;
    refIndex = 0;
    tree = moduleObj.exports.default();
    if (effectRunCount === 0) {
      effectRunCount = 1;
      for (const effect of pendingEffects) {
        const cleanup = effect();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      }
      pendingEffects = [];
    }
    return tree;
  }

  function unmount() {
    for (const cleanup of cleanups) cleanup();
  }

  function findElement(node, predicate) {
    if (!node || typeof node !== 'object') return null;
    if (predicate(node)) return node;
    const children = node.props?.children;
    if (Array.isArray(children)) {
      for (const child of children) {
        const found = findElement(child, predicate);
        if (found) return found;
      }
    } else if (children) {
      return findElement(children, predicate);
    }
    return null;
  }

  return {
    exports: moduleObj.exports,
    states,
    render,
    unmount,
    findElement,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('App formatting helpers handle malformed Opt values, non-finite scores, and unprintable errors', () => {
  const { exports } = loadTranspiledApp({
    pack_info: async () => ({
      loaded: false,
      label: [],
      version: [],
      docs: [],
      blocks: [],
      terms: [],
    }),
    search: async () => [],
  });

  assert.equal(exports.readOpt(['ok']), 'ok');
  assert.equal(exports.readOpt([]), undefined);
  assert.equal(exports.readOpt(null), undefined);
  assert.equal(exports.readOpt(undefined), undefined);
  assert.equal(exports.readOpt('not-an-array'), undefined);

  assert.equal(exports.formatCount([42n]), '42');
  assert.equal(exports.formatCount([]), '--');
  assert.equal(exports.formatCount(null), '--');

  assert.equal(exports.formatScore(0.8756), '0.876');
  assert.equal(exports.formatScore(Number.NaN), '--');
  assert.equal(exports.formatScore(Number.POSITIVE_INFINITY), '--');
  assert.equal(exports.formatScore(Number.NEGATIVE_INFINITY), '--');
  assert.equal(exports.formatScore(undefined), '--');

  assert.equal(exports.formatError(new Error('boom')), 'boom');
  assert.equal(exports.formatError(Object.create(null)), 'Unknown error');
  assert.equal(exports.formatError(''), 'Unknown error');
  const throwingErr = new Error('hidden');
  Object.defineProperty(throwingErr, 'message', {
    get() {
      throw new Error('getter failed');
    },
  });
  assert.equal(exports.formatError(throwingErr), 'Unknown error');
});

test('App handleSearch drops stale out-of-order responses, blocks unloaded submits, and guards unmount', async () => {
  const searchCalls = [];
  const actor = {
    pack_info: async () => ({
      loaded: true,
      label: ['demo'],
      version: [1],
      docs: [2n],
      blocks: [4n],
      terms: [10n],
    }),
    search: (q) => {
      const d = deferred();
      searchCalls.push({ q, d });
      return d.promise;
    },
  };

  const harness = loadTranspiledApp(actor);
  let tree = harness.render();

  // Submitting before pack_info resolves must not invoke actor.search.
  let form = harness.findElement(tree, (n) => n.type === 'form');
  await form.props.onSubmit({ preventDefault() {} });
  assert.equal(searchCalls.length, 0);

  // Flush pack_info promise and re-render.
  await new Promise((r) => setImmediate(r));
  tree = harness.render();

  const setQuery = (value) => {
    const input = harness.findElement(tree, (n) => n.type === 'input');
    input.props.onChange({ target: { value } });
    tree = harness.render();
  };

  setQuery('first');
  form = harness.findElement(tree, (n) => n.type === 'form');
  const firstSearch = form.props.onSubmit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));

  setQuery('second');
  form = harness.findElement(tree, (n) => n.type === 'form');
  const secondSearch = form.props.onSubmit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));

  assert.equal(searchCalls.length, 2);

  // Resolve the newer second search first, then the stale first search.
  const hitSecond = {
    block_id: 2n,
    score: 0.9,
    text: 'fresh result',
    source: ['s2'],
    namespace: ['ns'],
  };
  const hitFirst = {
    block_id: 1n,
    score: 0.5,
    text: 'stale result',
    source: ['s1'],
    namespace: ['ns'],
  };

  searchCalls[1].d.resolve([hitSecond]);
  await secondSearch;
  searchCalls[0].d.resolve([hitFirst]);
  await firstSearch;

  // results state (index 2) must keep the newer second search hit, not the stale one.
  assert.deepEqual(harness.states[2], [hitSecond]);
  // isSearching state (index 4) must be false and error state (index 7) null.
  assert.equal(harness.states[4], false);
  assert.equal(harness.states[7], null);

  // Malformed non-array search response surfaces an error cleanly instead of crashing render.
  setQuery('bad-shape');
  form = harness.findElement(tree, (n) => n.type === 'form');
  const badSearch = form.props.onSubmit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));
  searchCalls[2].d.resolve('not-an-array');
  await badSearch;
  assert.deepEqual(harness.states[2], []);
  assert.match(String(harness.states[7]), /malformed result list/i);

  // Unmounting while a search is in flight prevents stale state writes.
  setQuery('after-unmount');
  form = harness.findElement(tree, (n) => n.type === 'form');
  const unmountedSearch = form.props.onSubmit({ preventDefault() {} });
  await new Promise((r) => setImmediate(r));
  harness.unmount();
  searchCalls[3].d.resolve([hitFirst]);
  await unmountedSearch;
  assert.deepEqual(harness.states[2], []);
});
