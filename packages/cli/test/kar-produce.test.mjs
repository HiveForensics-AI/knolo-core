import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { openEvidenceCatalog } from '../../core/dist/experimental/kar/authoring/catalog.js';
import { readBounded, resolveUserPath } from '../bin/kar-limits.mjs';

const repo = path.resolve(process.cwd(), '../..');
const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');
const encoder = new TextEncoder();

function run(args, cwd = repo) {
  const result = spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('domain commands validate, inspect, and test the contracts pack', () => {
  const validated = run(['kar', 'domain', 'validate', 'domains/contracts']);
  assert.equal(validated.status, 0, validated.stderr || validated.stdout);
  assert.match(validated.stdout, /CEG DOMAIN VALID/);
  assert.match(validated.stdout, /sha256-/);
  const inspected = run(['kar', 'domain', 'inspect', 'domains/contracts', '--json']);
  assert.equal(inspected.status, 0, inspected.stderr || inspected.stdout);
  const report = JSON.parse(inspected.stdout);
  assert.equal(report.id, 'contracts');
  assert.equal(report.version, '1');
  assert.ok(report.relations.includes('permits'));
  assert.ok(report.planTemplates.includes('balanced-review'));
  const tested = run(['kar', 'domain', 'test', 'domains/contracts']);
  assert.equal(tested.status, 0, tested.stderr || tested.stdout);
  assert.match(tested.stdout, /CEG DOMAIN PASS/);
  assert.match(tested.stdout, /rules unmatched  \(none\)/);
});

test('produce rules, review, and apply do not overwrite or auto-accept a model', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kar-produce-'));
  const image = createKnowledgeImageV5({
    actor: 'kar-produce-cli',
    sequence: 1,
    objects: [{
      kind: 'chunk',
      bytes: encoder.encode('The agreement may terminate after notice.\nThe agreement may not terminate during the annual term.\nThe duty stands except when notice is late.\n'),
      meta: { source: 'terms.md', type: 'contract' },
    }],
  });
  const imagePath = path.join(directory, 'knowledge.knolo');
  writeFileSync(imagePath, image.bytes);
  const proposals = path.join(directory, 'proposals.json');
  const produced = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', proposals]);
  assert.equal(produced.status, 0, produced.stderr || produced.stdout);
  const again = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', proposals]);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /Refusing to overwrite/);
  const review = run(['kar', 'produce', 'review', proposals]);
  assert.equal(review.status, 0, review.stderr || review.stdout);
  assert.match(review.stdout, /PROPOSAL/);
  assert.match(review.stdout, /contracts\.termination\.permission\.v1/);
  assert.match(review.stdout, /contracts\.termination\.prohibition\.v1/);
  const source = path.join(directory, 'generated.ceg.yaml');
  const applied = run(['kar', 'produce', 'apply', '--proposals', proposals, '--out', source]);
  assert.equal(applied.status, 0, applied.stderr || applied.stdout);
  assert.match(readFileSync(source, 'utf8'), /permits/);
  assert.match(readFileSync(source, 'utf8'), /prohibits/);
  const auto = path.join(directory, 'auto.ceg.yaml');
  const automatic = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', auto, '--auto']);
  assert.equal(automatic.status, 0, automatic.stderr || automatic.stdout);
  assert.equal(readFileSync(`${directory}/auto.ceg.production.json`, 'utf8').includes('"format": "ceg-producer-run-1'), true);
  const catalog = openEvidenceCatalog(image.bytes);
  const evidenceId = catalog.catalog.objects[0].id;
  const modelPath = path.join(directory, 'model.json');
  writeFileSync(modelPath, JSON.stringify({
    format: 'ceg-model-proposals-1',
    model: { id: 'mock', version: '0' },
    concepts: [],
    relations: [{ from: 'agreement', type: 'permits', to: 'termination', evidenceId, quote: 'may terminate' }],
    bindings: [],
    aliases: [{ phrase: 'room', concept: 'lodging' }],
  }));
  const blocked = run(['kar', 'produce', 'model', '--input', modelPath, '--out', path.join(directory, 'model-run.json'), '--auto', '--image', imagePath, '--domain', 'domains/contracts']);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /cannot be auto-accepted/);
  const modelOut = path.join(directory, 'model-run.json');
  const modeled = run(['kar', 'produce', 'model', '--input', modelPath, '--out', modelOut, '--image', imagePath, '--domain', 'domains/contracts']);
  assert.equal(modeled.status, 0, modeled.stderr || modeled.stdout);
  const modelRun = JSON.parse(readFileSync(modelOut, 'utf8'));
  assert.equal(modelRun.proposals.every((item) => item.state === 'PROPOSED'), true);
  const modelSource = path.join(directory, 'model.ceg.yaml');
  const modelApplied = run(['kar', 'produce', 'apply', '--proposals', modelOut, '--out', modelSource]);
  assert.equal(modelApplied.status, 0, modelApplied.stderr || modelApplied.stdout);
  assert.equal(readFileSync(modelSource, 'utf8').includes('lodging'), false);
  assert.equal(readFileSync(modelSource, 'utf8').includes('permits'), false);
});

test('kar-limits resolveUserPath and readBounded reject empty, blank, NUL, and non-string paths', () => {
  for (const bad of ['', '   ', '\t\n', 'file\0.txt', null, undefined, 123, {}]) {
    assert.throws(
      () => resolveUserPath(bad),
      /KAR_INPUT_PATH_INVALID/
    );
    assert.throws(
      () => readBounded(bad, 1024),
      /KAR_INPUT_PATH_INVALID/
    );
  }
});

test('kar produce rolls back partial --auto output and refuses dangling symlink --out', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'kar-produce-wx-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({
    actor: 'kar-produce-wx',
    sequence: 1,
    objects: [{
      kind: 'chunk',
      bytes: encoder.encode('The agreement may terminate after notice.'),
      meta: { source: 'terms.md', type: 'contract' },
    }],
  });
  const imagePath = path.join(directory, 'knowledge.knolo');
  writeFileSync(imagePath, image.bytes);

  const autoOut = path.join(directory, 'auto.ceg.JSON');
  const prodPath = path.join(directory, 'auto.ceg.production.json');
  writeFileSync(prodPath, '{"existing":true}\n');
  const blocked = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', autoOut, '--auto']);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /Refusing to overwrite/);
  assert.equal(existsSync(autoOut), false);

  rmSync(prodPath);
  const created = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', autoOut, '--auto']);
  assert.equal(created.status, 0, created.stderr || created.stdout);
  assert.doesNotThrow(() => JSON.parse(readFileSync(autoOut, 'utf8')));

  const missingTarget = path.join(directory, 'outside-target.json');
  const danglingLink = path.join(directory, 'dangling.json');
  try {
    symlinkSync(missingTarget, danglingLink);
  } catch (error) {
    if (error?.code === 'EPERM' || error?.code === 'EACCES') return;
    throw error;
  }
  const symlinkRun = run(['kar', 'produce', 'rules', '--image', imagePath, '--domain', 'domains/contracts', '--out', danglingLink]);
  assert.equal(symlinkRun.status, 1);
  assert.match(symlinkRun.stderr, /Refusing to overwrite/);
  assert.equal(existsSync(missingTarget), false);
});

test('kar domain validate returns CEG_DOMAIN_INVALID when rules or plans is a file', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-domain-notdir-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'domain.yaml'), JSON.stringify({
    format: 'ceg-domain-1',
    id: 'demo',
    version: '1',
    conceptKinds: [{ id: 'agreement' }],
    concepts: [{ name: 'agreement', kind: 'agreement' }],
    relations: ['permits'],
  }));
  writeFileSync(path.join(dir, 'rules'), 'not a directory');
  const res = run(['kar', 'domain', 'validate', dir, '--json']);
  assert.equal(res.status, 1);
  const body = JSON.parse(res.stdout);
  assert.equal(body.ok, false);
  assert.ok(body.diagnostics.some((d) => d.code === 'CEG_DOMAIN_INVALID' && d.path === 'rules'));
});

test('kar produce rules and ontology honor --json when --auto is set', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-produce-auto-json-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({
    actor: 'kar-produce-auto-json',
    sequence: 1,
    objects: [{
      kind: 'chunk',
      bytes: encoder.encode('The agreement may terminate after notice.\n'),
      meta: { source: 'terms.md', type: 'contract' },
    }],
  });
  const imagePath = path.join(dir, 'knowledge.knolo');
  writeFileSync(imagePath, image.bytes);

  const rulesOut = path.join(dir, 'rules.ceg.yaml');
  const rulesRes = run([
    'kar', 'produce', 'rules',
    '--image', imagePath,
    '--domain', 'domains/contracts',
    '--out', rulesOut,
    '--auto',
    '--json',
  ]);
  assert.equal(rulesRes.status, 0, rulesRes.stderr || rulesRes.stdout);
  const rulesReport = JSON.parse(rulesRes.stdout);
  const rulesProdPath = path.join(dir, 'rules.ceg.production.json');
  const rulesRun = JSON.parse(readFileSync(rulesProdPath, 'utf8'));
  assert.equal(rulesReport.ok, true);
  assert.equal(rulesReport.proposals, rulesRun.proposals.length);
  assert.equal(rulesReport.domainPackRoot, rulesRun.provenance.domainPackRoot);
  assert.equal(rulesReport.output, rulesOut);
  assert.equal(rulesReport.production, rulesProdPath);
  assert.equal(existsSync(rulesOut), true);

  const ontOut = path.join(dir, 'ontology.ceg.yaml');
  const ontRes = run([
    'kar', 'produce', 'ontology',
    '--input', 'examples/kar-ceg/json-import/ontology.json',
    '--mapping', 'examples/kar-ceg/json-import/mapping.json',
    '--out', ontOut,
    '--auto',
    '--json',
  ]);
  assert.equal(ontRes.status, 0, ontRes.stderr || ontRes.stdout);
  const ontReport = JSON.parse(ontRes.stdout);
  const ontProdPath = path.join(dir, 'ontology.ceg.production.json');
  const ontRun = JSON.parse(readFileSync(ontProdPath, 'utf8'));
  assert.equal(ontReport.ok, true);
  assert.equal(ontReport.proposals, ontRun.proposals.length);
  assert.equal(ontReport.output, ontOut);
  assert.equal(ontReport.production, ontProdPath);
  assert.equal('domainPackRoot' in ontReport, false);
  assert.equal(existsSync(ontOut), true);
});
