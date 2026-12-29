import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';

const repo = path.resolve(process.cwd(), '../..');
const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');
const manual = path.resolve(repo, 'examples/kar-ceg/manual');

function run(args, cwd = repo) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

test('ceg examples compile and evaluate offline', () => {
  const ran = spawnSync(process.execPath, [path.join(repo, 'examples/kar-ceg/run-all.mjs')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(ran.status, 0, ran.stderr || ran.stdout);
  assert.match(ran.stdout, /SATISFIED/);
  assert.match(ran.stdout, /IMPORTED related/);
  assert.match(ran.stdout, /VERIFIED/);
});

test('kar graph and package commands round-trip the manual example', () => {
  const lint = run(['kar', 'graph', 'lint', 'knowledge.ceg.yaml', '--image', 'knowledge.knolo'], manual);
  assert.equal(lint.status, 0, lint.stderr || lint.stdout);
  const review = run(['kar', 'graph', 'review', 'knowledge.ceg.yaml', '--image', 'knowledge.knolo'], manual);
  assert.equal(review.status, 0, review.stderr || review.stdout);
  assert.match(review.stdout, /CEG SOURCE REVIEW/);
  assert.match(review.stdout, /cancel-barred/);
  assert.match(review.stdout, /enterprise customer may not cancel/i);
  const built = run([
    'kar', 'graph', 'build',
    '--image', 'knowledge.knolo',
    '--source', 'knowledge.ceg.yaml',
    '--out', 'knowledge.kar.json',
    '--json',
  ], manual);
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const report = JSON.parse(built.stdout);
  assert.equal(report.ok, true);
  assert.match(report.semanticRoot, /^sha256-[0-9a-f]{64}$/);
  assert.equal(report.nodes, 2);
  assert.equal(report.relations, 2);
  assert.equal(report.bindings, 2);
  const validated = run([
    'kar', 'graph', 'validate',
    '--image', 'knowledge.knolo',
    '--graph', 'knowledge.kar.json',
    '--build', 'knowledge.kar.build.json',
  ], manual);
  assert.equal(validated.status, 0, validated.stderr || validated.stdout);
  assert.match(validated.stdout, /CEG VALID/);
  const inspected = run(['kar', 'graph', 'inspect', 'knowledge.kar.json'], manual);
  assert.equal(inspected.status, 0, inspected.stderr || inspected.stdout);
  assert.match(inspected.stdout, /knolo-ceg-compiler\/source-v1/);
  assert.match(inspected.stdout, /semanticRoot/);
  assert.match(inspected.stdout, /prohibits/);
  const bound = run(['kar', 'graph', 'inspect', 'knowledge.kar.json', '--image', 'knowledge.knolo'], manual);
  assert.equal(bound.status, 0, bound.stderr || bound.stdout);
  assert.match(bound.stdout, /image binding        bound/);
  const checked = run(['kar', 'graph', 'check', '--image', 'knowledge.knolo', '--graph', 'knowledge.kar.json'], manual);
  assert.equal(checked.status, 0, checked.stderr || checked.stdout);
  assert.match(checked.stdout, /CEG BOUND/);
  const rebuilt = run([
    'kar', 'graph', 'rebuild',
    '--image', 'knowledge.knolo',
    '--source', 'knowledge.ceg.yaml',
    '--previous', 'knowledge.kar.json',
    '--out', 'rebuilt.kar.json',
  ], manual);
  assert.equal(rebuilt.status, 0, rebuilt.stderr || rebuilt.stdout);
  assert.match(rebuilt.stdout, /CEG REBUILT/);
  const same = readFileSync(path.join(manual, 'knowledge.kar.json'), 'utf8');
  assert.equal(readFileSync(path.join(manual, 'rebuilt.kar.json'), 'utf8'), same);
  const other = path.join(manual, 'changed.ceg.yaml');
  writeFileSync(other, readFileSync(path.join(manual, 'knowledge.ceg.yaml'), 'utf8').replace('permits', 'qualifies'));
  const changed = run([
    'kar', 'graph', 'build',
    '--image', 'knowledge.knolo',
    '--source', 'changed.ceg.yaml',
    '--out', 'changed.kar.json',
  ], manual);
  assert.equal(changed.status, 0, changed.stderr || changed.stdout);
  const diff = run(['kar', 'graph', 'diff', 'knowledge.kar.json', 'changed.kar.json'], manual);
  assert.equal(diff.status, 0, diff.stderr || diff.stdout);
  assert.match(diff.stdout, /relations added\s+1/);
  assert.match(diff.stdout, /relations removed\s+1/);
  assert.match(diff.stdout, /old SemanticRoot/);
  assert.match(diff.stdout, /new SemanticRoot/);
  const packed = run([
    'kar', 'package',
    '--image', 'knowledge.knolo',
    '--graph', 'knowledge.kar.json',
    '--out', 'dist-bundle',
  ], manual);
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);
  assert.match(packed.stdout, /KAR PACKAGED/);
  const verified = run(['kar', 'package', 'verify', 'dist-bundle'], manual);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  assert.match(verified.stdout, /KAR BUNDLE VERIFIED/);
  const encoder = new TextEncoder();
  const staleImage = createKnowledgeImageV5({
    actor: 'ceg-stale-cli',
    sequence: 2,
    objects: [{ kind: 'chunk', bytes: encoder.encode('different evidence'), meta: { source: 'policy.md' } }],
  });
  const staleDir = mkdtempSync(path.join(tmpdir(), 'ceg-stale-'));
  writeFileSync(path.join(staleDir, 'knowledge.knolo'), staleImage.bytes);
  writeFileSync(path.join(staleDir, 'knowledge.kar.json'), same);
  const stale = run(['kar', 'graph', 'check', '--image', 'knowledge.knolo', '--graph', 'knowledge.kar.json'], staleDir);
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /CEG_STALE_IMAGE/);
  assert.match(stale.stdout, /Recompile from the CEG Source/);
  rmSync(staleDir, { recursive: true, force: true });
  rmSync(path.join(manual, 'rebuilt.kar.json'), { force: true });
  rmSync(path.join(manual, 'rebuilt.kar.build.json'), { force: true });
  rmSync(path.join(manual, 'changed.ceg.yaml'), { force: true });
  rmSync(path.join(manual, 'changed.kar.json'), { force: true });
  rmSync(path.join(manual, 'changed.kar.build.json'), { force: true });
  rmSync(path.join(manual, 'dist-bundle'), { recursive: true, force: true });
});

function inspectCoverage(...args) {
  const result = run(['kar', 'graph', 'inspect', 'knowledge.kar.json', ...args], path.join(repo, 'examples/kar-coverage'));
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

test('kar graph inspect --plan warns about missing-permit only for the gap plan', () => {
  const met = inspectCoverage('--plan', 'met.json');
  const gap = inspectCoverage('--plan', 'gap.json', '--image', 'knowledge.knolo');
  assert.match(gap, /^image binding\s+bound$/m);
  assert.doesNotMatch(met, /CEG_PLAN_REQUIREMENT_UNBOUND|missing-permit/);
  assert.match(gap, /^warning\s+CEG_PLAN_REQUIREMENT_UNBOUND\s+plans\[0\]\.F_S\.missing-permit\s+Requirement "missing-permit" is never bound\.$/m);
  for (const output of [met, gap]) {
    assert.match(output, /^mapped relations\s+requires$/m);
    assert.match(output, /^unmapped relations\s+\(none\)$/m);
  }

  const stale = run([
    'kar', 'graph', 'inspect', 'knowledge.kar.json',
    '--plan', 'gap.json', '--image', path.join(manual, 'knowledge.knolo'),
  ], path.join(repo, 'examples/kar-coverage'));
  assert.equal(stale.status, 1, stale.stderr || stale.stdout);
  assert.match(stale.stdout, /^image binding\s+CEG_STALE_IMAGE$/m);
  assert.match(stale.stdout, /CEG_PLAN_REQUIREMENT_UNBOUND.*missing-permit/);
});

test('kar graph inspect lists unmapped relations only when a plan is supplied', () => {
  assert.doesNotMatch(inspectCoverage(), /mapped relations|CEG_PLAN_/);
  const output = inspectCoverage('--plan', path.join(manual, 'plan.json'));
  assert.match(output, /^mapped relations\s+\(none\)$/m);
  assert.match(output, /^unmapped relations\s+requires$/m);
  assert.match(output, /^warning\s+CEG_PLAN_EMPTY_FRONTIER\s+plans\[0\]\.F_S\s/m);
  assert.match(output, /^warning\s+CEG_PLAN_UNMAPPED_RELATION\s+requires\s/m);
});

test('kar graph inspect --plan preserves the JSON readiness report', () => {
  const base = JSON.parse(inspectCoverage('--json'));
  assert.equal(base.readiness, null);
  const readiness = { mappedRelations: ['requires'], unmappedRelations: [], diagnostics: [] };
  assert.deepEqual(JSON.parse(inspectCoverage('--plan', 'met.json', '--json')), { ...base, readiness });
  const diagnostics = [{
    severity: 'warning',
    code: 'CEG_PLAN_REQUIREMENT_UNBOUND',
    path: 'plans[0].F_S.missing-permit',
    message: 'Requirement "missing-permit" is never bound.',
  }];
  assert.deepEqual(JSON.parse(inspectCoverage('--plan', 'gap.json', '--json')), {
    ...base, readiness: { ...readiness, diagnostics },
  });
});

test('kar graph rejects a missing evidence reference at build time', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ceg-missing-'));
  const encoder = new TextEncoder();
  const image = createKnowledgeImageV5({
    actor: 'ceg-missing-cli',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('only policy'), meta: { source: 'policy.md' } }],
  });
  writeFileSync(path.join(dir, 'knowledge.knolo'), image.bytes);
  writeFileSync(path.join(dir, 'knowledge.ceg.yaml'), `format: ceg-source-1
concepts:
  customer:
  cancellation:
evidence:
  missing:
    source: absent.md
relations:
  - from: customer
    type: prohibits
    to: cancellation
bindings:
  - concept: cancellation
    evidence: missing
    requirements:
      - cancel-barred
`);
  const built = run(['kar', 'graph', 'build', '--image', 'knowledge.knolo', '--source', 'knowledge.ceg.yaml', '--out', 'knowledge.kar.json'], dir);
  assert.equal(built.status, 1);
  assert.match(built.stdout, /CEG_EVIDENCE_NOT_FOUND/);
  rmSync(dir, { recursive: true, force: true });
});

test('kar graph lint, kar graph review, and kar produce model read --image from a global install where @knolo/core is nested under the CLI', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-graph-global-'));
  try {
    // npm install -g keeps dependencies inside the package folder, so the
    // checkout path ../../core/dist does not exist next to the CLI.
    const cliRoot = path.join(dir, 'lib/node_modules/@knolo/cli');
    cpSync(path.resolve(process.cwd(), 'bin'), path.join(cliRoot, 'bin'), { recursive: true });
    cpSync(path.resolve(process.cwd(), 'package.json'), path.join(cliRoot, 'package.json'));
    mkdirSync(path.join(cliRoot, 'node_modules/@knolo'), { recursive: true });
    symlinkSync(path.resolve(process.cwd(), '../core'), path.join(cliRoot, 'node_modules/@knolo/core'), 'junction');
    const runGlobal = (args) => {
      const result = spawnSync(process.execPath, [path.join(cliRoot, 'bin/knolo.mjs'), ...args], { cwd: manual, encoding: 'utf8' });
      return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
    };
    const lint = runGlobal(['kar', 'graph', 'lint', 'knowledge.ceg.yaml', '--image', 'knowledge.knolo']);
    assert.equal(lint.status, 0, lint.stderr || lint.stdout);
    assert.match(lint.stdout, /CEG LINT/);
    const review = runGlobal(['kar', 'graph', 'review', 'knowledge.ceg.yaml', '--image', 'knowledge.knolo']);
    assert.equal(review.status, 0, review.stderr || review.stdout);
    assert.match(review.stdout, /CEG SOURCE REVIEW/);
    const modelPath = path.join(dir, 'model.json');
    writeFileSync(modelPath, JSON.stringify({
      format: 'ceg-model-proposals-1',
      model: { id: 'mock', version: '0' },
      concepts: [],
      relations: [],
      bindings: [],
      aliases: [],
    }));
    const modelOut = path.join(dir, 'model-run.json');
    const modeled = runGlobal(['kar', 'produce', 'model', '--input', modelPath, '--out', modelOut, '--image', 'knowledge.knolo']);
    assert.equal(modeled.status, 0, modeled.stderr || modeled.stdout);
    assert.equal(JSON.parse(readFileSync(modelOut, 'utf8')).format, 'ceg-producer-run-1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function rebuildFixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-rebuild-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of [
    'knowledge.knolo',
    'knowledge.ceg.yaml',
    'knowledge.kar.json',
    'knowledge.kar.build.json',
  ]) {
    copyFileSync(path.join(manual, name), path.join(dir, name));
  }
  // One relation changes, so the semantic diff must show it.
  writeFileSync(
    path.join(dir, 'changed.ceg.yaml'),
    readFileSync(path.join(dir, 'knowledge.ceg.yaml'), 'utf8').replace(
      'permits',
      'qualifies'
    )
  );
  return dir;
}

test('rebuild in place diffs against the previous graph, not the new one', (t) => {
  const dir = rebuildFixture(t);
  const before = readFileSync(path.join(dir, 'knowledge.kar.json'), 'utf8');
  const rebuilt = run(
    [
      'kar',
      'graph',
      'rebuild',
      '--image',
      'knowledge.knolo',
      '--source',
      'changed.ceg.yaml',
      '--previous',
      'knowledge.kar.json',
      '--out',
      'knowledge.kar.json',
      '--json',
    ],
    dir
  );
  assert.equal(rebuilt.status, 0, rebuilt.stderr || rebuilt.stdout);
  const report = JSON.parse(rebuilt.stdout);
  assert.equal(report.diff.ok, true);
  assert.notEqual(
    report.diff.semanticRoot.before,
    report.diff.semanticRoot.after
  );
  assert.equal(report.diff.semanticRoot.after, report.semanticRoot);
  assert.equal(report.diff.relations.added.length, 1);
  assert.equal(report.diff.relations.removed.length, 1);
  assert.notEqual(
    readFileSync(path.join(dir, 'knowledge.kar.json'), 'utf8'),
    before
  );
});

test('rebuild writes nothing when the previous JSON is not a committed graph', (t) => {
  const dir = rebuildFixture(t);
  const previous = path.join(dir, 'previous.json');
  const out = path.join(dir, 'new.kar.json');
  const build = path.join(dir, 'new.kar.build.json');
  writeFileSync(previous, JSON.stringify({ readable: true }));
  const result = run(
    [
      'kar',
      'graph',
      'rebuild',
      '--image',
      'knowledge.knolo',
      '--source',
      'changed.ceg.yaml',
      '--previous',
      'previous.json',
      '--out',
      'new.kar.json',
      '--json',
    ],
    dir
  );
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stdout, /CEG_SOURCE_INVALID/);
  assert.equal(existsSync(out), false);
  assert.equal(existsSync(build), false);
});

test('rebuild writes nothing when --previous is missing or unreadable', (t) => {
  const dir = rebuildFixture(t);
  const base = [
    'kar',
    'graph',
    'rebuild',
    '--image',
    'knowledge.knolo',
    '--source',
    'changed.ceg.yaml',
  ];

  const missing = run([...base, '--out', 'new.kar.json'], dir);
  assert.notEqual(missing.status, 0, missing.stdout);
  assert.match(missing.stderr, /Missing --previous/);
  assert.equal(existsSync(path.join(dir, 'new.kar.json')), false);
  assert.equal(existsSync(path.join(dir, 'new.kar.build.json')), false);

  const graph = readFileSync(path.join(dir, 'knowledge.kar.json'), 'utf8');
  const build = readFileSync(
    path.join(dir, 'knowledge.kar.build.json'),
    'utf8'
  );
  const unreadable = run(
    [...base, '--previous', 'typo.kar.json', '--out', 'knowledge.kar.json'],
    dir
  );
  assert.notEqual(unreadable.status, 0, unreadable.stdout);
  assert.match(unreadable.stderr, /typo\.kar\.json/);
  assert.equal(
    readFileSync(path.join(dir, 'knowledge.kar.json'), 'utf8'),
    graph
  );
  assert.equal(
    readFileSync(path.join(dir, 'knowledge.kar.build.json'), 'utf8'),
    build
  );
});
