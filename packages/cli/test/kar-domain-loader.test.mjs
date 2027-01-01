import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cliDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(cliDir, 'bin', 'knolo.mjs');
const planFile = path.join(
  cliDir,
  '../../domains/contracts/plans/balanced-review.json'
);
const validPlan = JSON.parse(fs.readFileSync(planFile, 'utf8'));

const BASE = {
  format: 'ceg-domain-1',
  id: 'demo',
  version: '1',
  conceptKinds: [{ id: 'agreement' }],
  concepts: [{ name: 'agreement', kind: 'agreement' }],
  relations: ['permits'],
};

function runValidate(dir) {
  const args = [cliPath, 'kar', 'domain', 'validate', dir, '--json'];
  const res = spawnSync(process.execPath, args, {
    cwd: cliDir,
    encoding: 'utf8',
  });
  return { status: res.status ?? 1, stdout: res.stdout ?? '' };
}

function withDomain(t, doc, files = {}) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'kar-domain-loader-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const text = typeof doc === 'string' ? doc : JSON.stringify(doc);
  fs.writeFileSync(path.join(dir, 'domain.yaml'), text);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

function assertInvalid(dir, expectedPath) {
  const res = runValidate(dir);
  assert.equal(res.status, 1, res.stdout);
  const body = JSON.parse(res.stdout);
  assert.equal(body.ok, false);
  const hit = body.diagnostics.some(
    (d) => d.code === 'CEG_DOMAIN_INVALID' && d.path === expectedPath
  );
  assert.ok(hit, res.stdout);
}

test('rejects non-array rules in domain.yaml instead of discarding them', (t) => {
  for (const rules of ['bad', { id: 'r1' }, null, 42]) {
    const dir = withDomain(t, { ...BASE, rules }, { 'rules/empty.json': '[]' });
    assertInvalid(dir, 'rules');
  }
});

test('rejects non-object and array planTemplates in domain.yaml', (t) => {
  for (const planTemplates of ['bad', null, 123, [], [validPlan]]) {
    const dir = withDomain(t, { ...BASE, planTemplates });
    assertInvalid(dir, 'planTemplates');
  }
});

test('rejects reserved __proto__, constructor, and prototype plan files', (t) => {
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const files = { [`plans/${key}.json`]: JSON.stringify(validPlan) };
    assertInvalid(withDomain(t, BASE, files), `planTemplates.${key}`);
  }
});

test('merges valid inline and directory rules and planTemplates', (t) => {
  const rule = (id, pattern) => ({
    id,
    autoAccept: false,
    kind: 'phrase',
    pattern,
  });
  const doc = {
    ...BASE,
    rules: [rule('inline.rule.v1', 'inline')],
    planTemplates: { 'inline-plan': validPlan },
  };
  const files = {
    'rules/file.json': JSON.stringify([rule('file.rule.v1', 'from-file')]),
    'plans/file-plan.json': JSON.stringify(validPlan),
  };
  const res = runValidate(withDomain(t, doc, files));
  assert.equal(res.status, 0, res.stdout);
  const body = JSON.parse(res.stdout);
  assert.equal(body.ok, true);
  assert.equal(body.rules, 2);
  assert.deepEqual(body.plans, ['file-plan', 'inline-plan']);
});
