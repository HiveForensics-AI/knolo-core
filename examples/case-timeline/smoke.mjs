import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);

function runExample(script) {
  const result = spawnSync(process.execPath, [path.join(repoRoot, script)], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

test('programmatic case timeline example verifies a cited export', () => {
  const output = runExample('examples/case-timeline/programmatic.mjs');
  assert.match(output, /ACME PHARMACY/);
  assert.match(output, /designed to support evidence work/);
});

test('custom layout parser example extracts Harbor transactions', () => {
  const output = runExample('examples/case-timeline/custom-layout.mjs');
  assert.match(output, /"layout": "harbor"/);
  assert.match(output, /CORNER MARKET/);
});

test('OCR adapter stub fills a textless statement page', () => {
  const output = runExample('examples/case-timeline/ocr-adapter.mjs');
  assert.match(output, /"ocrApplied": true/);
  assert.match(output, /CORNER MARKET/);
});
