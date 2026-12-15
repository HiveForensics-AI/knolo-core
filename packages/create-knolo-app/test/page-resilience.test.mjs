import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const pagePath = fileURLToPath(
  new URL('../template/app/page.js', import.meta.url)
);

function mountHome(fetchImpl) {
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
  };
  vm.runInNewContext(transpiled, sandbox, { filename: pagePath });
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

  return { render, findNode, collectText };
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
