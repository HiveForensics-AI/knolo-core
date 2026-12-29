import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const pagePath = fileURLToPath(
  new URL('../template/app/page.js', import.meta.url)
);

function mountHome(fetchImpl, extraGlobals = {}) {
  const source = readFileSync(pagePath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const states = [];
  let cursor = 0;

  const React = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat(Infinity) };
    },
    useState(initial) {
      const idx = cursor++;
      if (!(idx in states)) {
        states[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (next) => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
  };

  const exportsObj = {};
  const mod = { exports: exportsObj };
  const sandbox = {
    exports: exportsObj,
    module: mod,
    require(specifier) {
      if (specifier === 'react') return React;
      throw new Error(`Unexpected import: ${specifier}`);
    },
    React,
    fetch: fetchImpl,
    ...extraGlobals,
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(transpiled, ctx, { filename: pagePath });
  const Home = mod.exports.default;

  function render() {
    cursor = 0;
    return Home();
  }

  function findNode(node, predicate) {
    if (!node || typeof node !== 'object') return null;
    if (predicate(node)) return node;
    for (const child of node.children ?? []) {
      const match = findNode(child, predicate);
      if (match) return match;
    }
    return null;
  }

  function collectText(node) {
    if (node === null || node === undefined || typeof node === 'boolean') {
      return '';
    }
    if (typeof node === 'string' || typeof node === 'number') {
      return String(node);
    }
    return (node.children ?? []).map(collectText).join('');
  }

  return { render, findNode, collectText, ctx };
}

test('starter chat page surfaces HTTP status for non-JSON or null error responses instead of network error', async () => {
  for (const response of [
    new Response('<html>502 Bad Gateway</html>', {
      status: 502,
      headers: { 'content-type': 'text/html' },
    }),
    new Response('null', {
      status: 500,
      headers: { 'content-type': 'application/json' },
    }),
  ]) {
    const app = mountHome(async () => response);
    let tree = app.render();
    const input = app.findNode(tree, (n) => n.type === 'input');
    input.props.onChange({ target: { value: 'hello' } });
    tree = app.render();
    const form = app.findNode(tree, (n) => n.type === 'form');
    await form.props.onSubmit({ preventDefault() {} });
    tree = app.render();
    const errorNode = app.findNode(
      tree,
      (n) => n.type === 'p' && n.props.className === 'error'
    );
    assert.ok(errorNode, 'expected an error banner');
    const errorText = app.collectText(errorNode);
    assert.match(errorText, new RegExp(`HTTP ${response.status}`));
    assert.doesNotMatch(errorText, /Network error/);
  }
});

test('starter chat page tolerates non-array hits, null hits, and missing or non-finite scores without throwing', async () => {
  const badHitsApp = mountHome(
    async () =>
      new Response(JSON.stringify({ answer: 'No sources', hits: 'corrupt' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
  );
  let tree = badHitsApp.render();
  badHitsApp
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'hello' } });
  tree = badHitsApp.render();
  await badHitsApp
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = badHitsApp.render();
  assert.match(badHitsApp.collectText(tree), /No sources/);

  const badScoresApp = mountHome(
    async () =>
      new Response(
        JSON.stringify({
          answer: 'Partial hits',
          hits: [
            null,
            { title: 'Missing Score', path: 'docs/a.md', snippet: 'A' },
            {
              title: 'String Score',
              path: 'docs/b.md',
              score: '0.5',
              snippet: 'B',
            },
            {
              title: 'Valid Score',
              path: 'docs/c.md',
              score: 0.875,
              snippet: 'C',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
  );
  tree = badScoresApp.render();
  badScoresApp
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'scores' } });
  tree = badScoresApp.render();
  await badScoresApp
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = badScoresApp.render();
  const rendered = badScoresApp.collectText(tree);
  assert.match(rendered, /Missing Score \(docs\/a\.md\).*score n\/a/);
  assert.match(rendered, /String Score \(docs\/b\.md\).*score n\/a/);
  assert.match(rendered, /Valid Score \(docs\/c\.md\).*score 0\.875/);
});

test('starter chat page renders valid assistant responses and formatted hit scores', async () => {
  const app = mountHome(
    async () =>
      new Response(
        JSON.stringify({
          answer: 'Citations show provenance.',
          hits: [
            {
              title: 'Citations',
              path: 'docs/citations.md',
              score: 0.9124,
              snippet: 'Every answer points to a source.',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
  );
  let tree = app.render();
  app
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'citations' } });
  tree = app.render();
  await app
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = app.render();
  const rendered = app.collectText(tree);
  assert.match(rendered, /Citations show provenance\./);
  assert.match(rendered, /Citations \(docs\/citations\.md\).*score 0\.912/);
  assert.match(rendered, /Every answer points to a source\./);
});

test('starter chat page isRecord rejects built-in objects, prototype-stripped Errors, custom prototypes, and revoked Proxies while accepting null-prototype records', async () => {
  let nextPayload = null;
  const app = mountHome(
    async () =>
      new Response('placeholder', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    {
      JSON: {
        parse: () => nextPayload,
        stringify: JSON.stringify,
      },
    }
  );

  const invalidPayloads = vm.runInContext(
    `(() => {
      const strippedErrObj = Object.assign(
        Object.setPrototypeOf(new Error('boom'), Object.prototype),
        { answer: 'bad', hits: [] }
      );
      const strippedErrNull = Object.assign(
        Object.setPrototypeOf(new Error('boom'), null),
        { answer: 'bad', hits: [] }
      );
      const spoofedTagErr = Object.defineProperty(
        Object.assign(
          Object.setPrototypeOf(new Error('boom'), Object.prototype),
          { answer: 'bad', hits: [] }
        ),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      );
      const customProto = Object.assign(
        Object.create({ answer: 'bad', hits: [] }),
        { answer: 'bad', hits: [] }
      );
      return [
        Object.assign(new Date(), { answer: 'bad', hits: [] }),
        Object.assign(new Map(), { answer: 'bad', hits: [] }),
        Object.assign(new Set(), { answer: 'bad', hits: [] }),
        Object.assign(new RegExp('a'), { answer: 'bad', hits: [] }),
        Object.assign(new Error('boom'), { answer: 'bad', hits: [] }),
        strippedErrObj,
        strippedErrNull,
        spoofedTagErr,
        customProto,
      ];
    })()`,
    app.ctx
  );

  for (const bad of invalidPayloads) {
    nextPayload = bad;
    let tree = app.render();
    app
      .findNode(tree, (n) => n.type === 'input')
      .props.onChange({ target: { value: 'probe' } });
    tree = app.render();
    await app
      .findNode(tree, (n) => n.type === 'form')
      .props.onSubmit({ preventDefault() {} });
    tree = app.render();
    const errorNode = app.findNode(
      tree,
      (n) => n.type === 'p' && n.props.className === 'error'
    );
    assert.ok(errorNode, 'expected built-in/exotic payload to be rejected');
    assert.match(app.collectText(errorNode), /Invalid response from server/);
  }

  // Built-in objects inside hits are filtered out while null-prototype records pass.
  nextPayload = vm.runInContext(
    `(() => {
      const revokedHit = Proxy.revocable(
        { title: 'Revoked', path: 'docs/r.md', score: 0.9, snippet: 'R' },
        {}
      );
      revokedHit.revoke();
      const nullProtoHit = Object.assign(Object.create(null), {
        title: 'NullProto',
        path: 'docs/n.md',
        score: 0.75,
        snippet: 'Null prototype hit',
      });
      return Object.assign(Object.create(null), {
        answer: 'Filtered cleanly.',
        hits: [
          Object.assign(new Date(), { title: 'DateHit', score: 1, snippet: 'D' }),
          Object.setPrototypeOf(new Error('e'), Object.prototype),
          revokedHit.proxy,
          nullProtoHit,
        ],
      });
    })()`,
    app.ctx
  );

  let tree = app.render();
  app
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'valid null proto' } });
  tree = app.render();
  await app
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = app.render();
  const rendered = app.collectText(tree);
  assert.match(rendered, /Filtered cleanly\./);
  assert.match(rendered, /NullProto \(docs\/n\.md\).*score 0\.750/);
  assert.doesNotMatch(rendered, /DateHit/);
  assert.doesNotMatch(rendered, /Revoked/);

  // A revoked Proxy passed as hits fails closed to an empty hits list without surfacing a network error.
  nextPayload = vm.runInContext(
    `(() => {
      const revokedHits = Proxy.revocable([], {});
      revokedHits.revoke();
      return { answer: 'Revoked hits handled.', hits: revokedHits.proxy };
    })()`,
    app.ctx
  );
  tree = app.render();
  app
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'revoked hits' } });
  tree = app.render();
  await app
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = app.render();
  assert.match(app.collectText(tree), /Revoked hits handled\./);
  assert.doesNotMatch(app.collectText(tree), /Network error/);
});

test('starter chat page rejects stripped WeakRef/FinalizationRegistry/Promise payloads and handles sparse/neg-zero/throwing hits safely', async () => {
  let nextPayload = null;
  const app = mountHome(
    async () =>
      new Response('placeholder', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    {
      JSON: {
        parse: () => nextPayload,
        stringify: JSON.stringify,
      },
    }
  );

  const exoticPayloads = vm.runInContext(
    `(() => {
      const rej = Promise.reject(new Error('probe'));
      rej.catch(() => {});
      return [
        Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
          answer: 'bad',
          hits: [],
        }),
        Object.assign(
          Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
          { answer: 'bad', hits: [] }
        ),
        Object.assign(Object.setPrototypeOf(Promise.resolve(1), null), {
          answer: 'bad',
          hits: [],
        }),
        Object.assign(Object.setPrototypeOf(rej, null), {
          answer: 'bad',
          hits: [],
        }),
        Object.assign(Object.setPrototypeOf(new Number(1), null), {
          answer: 'bad',
          hits: [],
        }),
      ];
    })()`,
    app.ctx
  );

  for (const bad of exoticPayloads) {
    nextPayload = bad;
    let tree = app.render();
    app
      .findNode(tree, (n) => n.type === 'input')
      .props.onChange({ target: { value: 'exotic' } });
    tree = app.render();
    await app
      .findNode(tree, (n) => n.type === 'form')
      .props.onSubmit({ preventDefault() {} });
    tree = app.render();
    const errorNode = app.findNode(
      tree,
      (n) => n.type === 'p' && n.props.className === 'error'
    );
    assert.ok(errorNode, 'expected exotic payload rejection');
    assert.match(app.collectText(errorNode), /Invalid response from server/);
  }

  // Huge sparse hits array and -0 Proxy length fail closed in O(1) without OOM or network error.
  nextPayload = vm.runInContext(
    `(() => {
      const sparse = [];
      sparse[1e8] = { title: 'Sparse', score: 1, snippet: 'S' };
      return { answer: 'Sparse handled.', hits: sparse };
    })()`,
    app.ctx
  );
  const t0 = performance.now();
  let tree = app.render();
  app
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'sparse' } });
  tree = app.render();
  await app
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = app.render();
  assert.ok(performance.now() - t0 < 500);
  assert.match(app.collectText(tree), /Sparse handled\./);
  assert.doesNotMatch(app.collectText(tree), /Network error/);

  nextPayload = vm.runInContext(
    `(() => {
      const negZeroHits = new Proxy([], {
        get(target, prop, receiver) {
          if (prop === 'length') return -0;
          return Reflect.get(target, prop, receiver);
        },
      });
      return { answer: 'NegZero handled.', hits: negZeroHits };
    })()`,
    app.ctx
  );
  tree = app.render();
  app
    .findNode(tree, (n) => n.type === 'input')
    .props.onChange({ target: { value: 'negzero' } });
  tree = app.render();
  await app
    .findNode(tree, (n) => n.type === 'form')
    .props.onSubmit({ preventDefault() {} });
  tree = app.render();
  assert.match(app.collectText(tree), /NegZero handled\./);
  assert.doesNotMatch(app.collectText(tree), /Network error/);
});
