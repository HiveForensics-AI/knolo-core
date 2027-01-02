import assert from 'node:assert/strict';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { parseJsonText, readBoundedJson } from '../bin/kar-limits.mjs';

const repo = path.resolve(process.cwd(), '../..');
const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');
const exampleDir = path.resolve(repo, 'examples/kar');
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

test('kar help is available and experimental', () => {
  const help = run(['kar', '--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /knolo kar evaluate/);
  assert.match(help.stdout, /kar-1-research-1/);
  const root = run(['help']);
  assert.match(root.stdout, /KAR evidence-set retrieval/);
  assert.match(help.stdout, /knolo kar conformance/);
  assert.match(help.stdout, /knolo kar coverage build/);
  assert.match(help.stdout, /knolo kar coverage verify/);
});

test('kar evaluate, verify, explain, and inspect the example', () => {
  const built = spawnSync(process.execPath, [path.join(exampleDir, 'run.mjs')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  assert.match(built.stdout, /SUPPORT/);
  assert.match(built.stdout, /OPPOSITION/);
  assert.match(built.stdout, /VERIFIED/);

  const args = [
    '--image', path.join(exampleDir, 'knowledge.knolo'),
    '--graph', path.join(exampleDir, 'knowledge.kar.json'),
    '--plan', path.join(exampleDir, 'plan.json'),
    '--query', 'Can this enterprise customer cancel?',
  ];
  const human = run(['kar', 'evaluate', ...args]);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /STATUS\nSATISFIED/);
  assert.match(human.stdout, /SUPPORT/);
  assert.match(human.stdout, /OPPOSITION/);
  assert.match(human.stdout, /QUALIFICATION/);
  assert.match(human.stdout, /TEMPORAL/);
  assert.match(human.stdout, /AUTHORITY/);
  assert.match(human.stdout, /SELECTED EVIDENCE/);
  assert.match(human.stdout, /KAR ROOT/);
  assert.match(human.stdout, /V5 STATE ROOT/);
  assert.match(human.stdout, /KAR KNOWLEDGE ROOT/);

  const json = run(['kar', 'evaluate', ...args, '--json']);
  assert.equal(json.status, 0, json.stderr);
  const evaluation = JSON.parse(json.stdout);
  assert.equal(evaluation.status, 'SATISFIED');
  assert.equal(evaluation.certificate.version, 'kar-1-research-1');
  assert.notEqual(evaluation.image.stateRoot, evaluation.image.knowledgeRoot);
  assert.ok(!('hits' in evaluation));

  const verified = run(['kar', 'verify', ...args, '--result', path.join(exampleDir, 'result.json')]);
  assert.equal(verified.status, 0, verified.stderr);
  assert.equal(verified.stdout.trim(), 'VERIFIED');

  const dir = mkdtempSync(path.join(tmpdir(), 'kar-cli-'));
  try {
    const tampered = JSON.parse(readFileSync(path.join(exampleDir, 'result.json'), 'utf8'));
    tampered.certificate.roots.karRoot = `${tampered.certificate.roots.karRoot.slice(0, -1)}0`;
    const tamperedPath = path.join(dir, 'tampered.json');
    writeFileSync(tamperedPath, JSON.stringify(tampered));
    const failed = run(['kar', 'verify', ...args, '--result', tamperedPath]);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stdout, /KAR_RESULT_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const explained = run(['kar', 'explain', '--result', path.join(exampleDir, 'result.json')]);
  assert.equal(explained.status, 0, explained.stderr);
  assert.match(explained.stdout, /status SATISFIED/);
  const partial = run(['kar', 'explain', '--result', path.join(exampleDir, 'result.json'), '--image', path.join(exampleDir, 'knowledge.knolo')]);
  assert.notEqual(partial.status, 0);
  assert.match(partial.stderr, /requires --image, --graph, --plan, and --query/);

  const inspected = run(['kar', 'inspect', '--image', args[1], '--graph', args[3], '--plan', args[5], '--query', args[7]]);
  assert.equal(inspected.status, 0, inspected.stderr);
  assert.match(inspected.stdout, /V5 state root/);
  assert.match(inspected.stdout, /KAR knowledge root/);
  assert.match(inspected.stdout, /CEG semantic root/);
  assert.match(inspected.stdout, /cover risk\s+low/);
  const state = inspected.stdout.match(/V5 state root\s+(\S+)/)?.[1];
  const knowledge = inspected.stdout.match(/KAR knowledge root\s+(\S+)/)?.[1];
  assert.notEqual(state, knowledge);
});

test('kar dossier builds, repeats, and fails closed on tampering', () => {
  const built = spawnSync(process.execPath, [path.join(exampleDir, 'run.mjs')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-dossier-'));
  const out = path.join(dir, 'dossier');
  const args = [
    '--image', path.join(exampleDir, 'knowledge.knolo'),
    '--graph', path.join(exampleDir, 'knowledge.kar.json'),
    '--plan', path.join(exampleDir, 'plan.json'),
    '--query', 'Can this enterprise customer cancel?',
    '--out', out,
  ];
  try {
    const first = run(['kar', 'dossier', 'build', ...args]);
    assert.equal(first.status, 0, first.stderr || first.stdout);
    assert.match(first.stdout, /Evidence requirements satisfied/);
    const evidence = readFileSync(path.join(out, 'evidence.md'), 'utf8');
    assert.match(evidence, /PROPOSITION/);
    assert.match(evidence, /Evidence requirements satisfied/);
    assert.doesNotMatch(evidence, /Claim proven true|Claim false/);
    const verified = run(['kar', 'dossier', 'verify', out]);
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    assert.equal(verified.stdout.trim(), 'VERIFIED');
    const againDir = path.join(dir, 'again');
    const again = run(['kar', 'dossier', 'build', ...args.slice(0, -1), againDir]);
    assert.equal(again.status, 0, again.stderr || again.stdout);
    assert.equal(readFileSync(path.join(out, 'manifest.json'), 'utf8'), readFileSync(path.join(againDir, 'manifest.json'), 'utf8'));
    assert.equal(readFileSync(path.join(out, 'certificate.json'), 'utf8'), readFileSync(path.join(againDir, 'certificate.json'), 'utf8'));
    assert.equal(readFileSync(path.join(out, 'evidence.md'), 'utf8'), readFileSync(path.join(againDir, 'evidence.md'), 'utf8'));
    const refused = run(['kar', 'dossier', 'build', ...args]);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /Refusing to overwrite/);
    const certificate = JSON.parse(readFileSync(path.join(out, 'certificate.json'), 'utf8'));
    certificate.roots.karRoot = `${certificate.roots.karRoot.slice(0, -1)}0`;
    writeFileSync(path.join(out, 'certificate.json'), JSON.stringify(certificate));
    const failed = run(['kar', 'dossier', 'verify', out]);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stdout, /KAR_RESULT_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kar coverage builds a gap report and fails closed on tampering', () => {
  const built = spawnSync(process.execPath, [path.join(repo, 'examples', 'kar-coverage', 'run.mjs')], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  assert.match(built.stdout, /Evidence requirements not satisfied/);
  const exampleDir = path.join(repo, 'examples', 'kar-coverage');
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-coverage-'));
  const out = path.join(dir, 'coverage');
  const args = [
    '--image', path.join(exampleDir, 'knowledge.knolo'),
    '--graph', path.join(exampleDir, 'knowledge.kar.json'),
    '--plan', path.join(exampleDir, 'met.json'),
    '--query', 'What evidence shows the valve is closed?',
    '--plan', path.join(exampleDir, 'gap.json'),
    '--query', 'What evidence shows the missing permit?',
    '--out', out,
  ];
  try {
    const first = run(['kar', 'coverage', 'build', ...args]);
    assert.equal(first.status, 0, first.stderr || first.stdout);
    assert.match(first.stdout, /Evidence requirements not satisfied/);
    assert.match(first.stdout, /Evidence requirements satisfied/);
    const verified = run(['kar', 'coverage', 'verify', out]);
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    assert.equal(verified.stdout.trim(), 'VERIFIED');
    const domainOut = path.join(dir, 'domain');
    const domainBuild = run(['kar', 'coverage', 'build',
      '--image', path.join(exampleDir, 'knowledge.knolo'),
      '--graph', path.join(exampleDir, 'knowledge.kar.json'),
      '--domain', path.join(repo, 'domains', 'contracts-v4'),
      '--template', 'support-only',
      '--query', 'May this agreement terminate?',
      '--out', domainOut,
    ]);
    assert.equal(domainBuild.status, 0, domainBuild.stderr || domainBuild.stdout);
    const domainVerify = run(['kar', 'coverage', 'verify', domainOut, '--domain', path.join(repo, 'domains', 'contracts-v4')]);
    assert.equal(domainVerify.status, 0, domainVerify.stderr || domainVerify.stdout);
    assert.equal(domainVerify.stdout.trim(), 'VERIFIED');
    const refused = run(['kar', 'coverage', 'build', ...args]);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /Refusing to overwrite/);
    const renderingPath = path.join(out, 'coverage.md');
    const rendering = readFileSync(renderingPath, 'utf8').replace('Evidence requirements satisfied', 'Claim proven');
    writeFileSync(renderingPath, rendering);
    const failed = run(['kar', 'coverage', 'verify', out]);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stdout, /KAR_RESULT_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kar benchmark annotation stays blind and rejects model humans', () => {
  const help = run(['kar', 'benchmark', '--help']);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /benchmark annotate/);
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-benchmark-'));
  const packet = {
    format: 'kar-annotation-packet-1',
    documentId: 'guide-example',
    domain: 'contracts',
    source: { title: 'Guide example', family: 'example', license: 'guide' },
    blocks: [
      { evidenceId: 'pay', heading: 'Payment', text: 'The customer shall pay the monthly fee.' },
      { evidenceId: 'missing', heading: 'Fees', text: 'Fees are subject to Schedule A.' },
      { evidenceId: 'dated', heading: 'Term', text: 'The agreement is effective 2026-04-01.' },
    ],
  };
  const decisions = {
    items: [
      {
        evidenceId: 'pay',
        action: 'label',
        quote: 'The customer shall pay the monthly fee.',
        relation: 'requires',
        from: 'agreement',
        fromKind: 'agreement',
        to: 'pay-fee',
        toKind: 'payment',
        requirements: ['payment-duty'],
      },
      { evidenceId: 'missing', action: 'incomplete', quote: 'Fees are subject to Schedule A.' },
      {
        evidenceId: 'dated',
        action: 'label',
        quote: 'The agreement is effective 2026-04-01.',
        relation: 'valid_after',
        from: 'agreement',
        fromKind: 'agreement',
        to: 'effective-date',
        toKind: 'effective-date',
        requirements: ['temporal-bound'],
        validFrom: '2026-04-01',
      },
    ],
  };
  const packetPath = path.join(dir, 'packet.json');
  const decisionsPath = path.join(dir, 'decisions.json');
  const out = path.join(dir, 'pass-a.json');
  writeFileSync(packetPath, JSON.stringify(packet));
  writeFileSync(decisionsPath, JSON.stringify(decisions));
  try {
    const labeled = run([
      'kar', 'benchmark', 'annotate',
      '--packet', packetPath,
      '--decisions', decisionsPath,
      '--out', out,
      '--role', 'human',
      '--reviewer-id', 'reviewer-a',
    ]);
    assert.equal(labeled.status, 0, labeled.stderr || labeled.stdout);
    const pass = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(pass.human, true);
    assert.equal(pass.blind, true);
    assert.equal(pass.sawProducerOutput, false);
    assert.equal(pass.items.length, 2);
    assert.equal(pass.items[1].validFrom, '2026-04-01');
    assert.equal(pass.incomplete[0].code, 'INCOMPLETE_REFERENCE');

    const invented = run([
      'kar', 'benchmark', 'annotate',
      '--packet', packetPath,
      '--decisions', decisionsPath,
      '--out', path.join(dir, 'bad-date.json'),
      '--role', 'human',
      '--reviewer-id', 'reviewer-a',
      '--proposals', 'proposals.json',
    ]);
    assert.notEqual(invented.status, 0);
    assert.match(invented.stderr, /Refusing --proposals/);

    const model = run([
      'kar', 'benchmark', 'annotate',
      '--packet', packetPath,
      '--decisions', decisionsPath,
      '--out', path.join(dir, 'model.json'),
      '--role', 'human',
      '--reviewer-id', 'llama3.1:latest',
    ]);
    assert.notEqual(model.status, 0);
    assert.match(model.stderr, /model-assistant/);

    const otherDecisions = {
      items: [
        {
          evidenceId: 'pay',
          action: 'label',
          quote: 'The customer shall pay the monthly fee.',
          relation: 'requires',
          from: 'agreement',
          fromKind: 'agreement',
          to: 'pay-monthly-fee',
          toKind: 'payment',
          requirements: ['payment-duty'],
        },
        {
          evidenceId: 'dated',
          action: 'label',
          quote: 'The agreement is effective 2026-04-01.',
          relation: 'valid_after',
          from: 'agreement',
          fromKind: 'agreement',
          to: 'effective-date',
          toKind: 'effective-date',
          requirements: ['temporal-bound'],
          validFrom: '2026-04-01',
        },
      ],
    };
    const otherPath = path.join(dir, 'decisions-b.json');
    const passB = path.join(dir, 'pass-b.json');
    writeFileSync(otherPath, JSON.stringify(otherDecisions));
    const second = run([
      'kar', 'benchmark', 'annotate',
      '--packet', packetPath,
      '--decisions', otherPath,
      '--out', passB,
      '--role', 'domain-expert',
      '--reviewer-id', 'reviewer-b',
    ]);
    assert.equal(second.status, 0, second.stderr || second.stdout);
    const compared = run(['kar', 'benchmark', 'agreement', '--a', out, '--b', passB, '--json']);
    assert.equal(compared.status, 0, compared.stderr || compared.stdout);
    const report = JSON.parse(compared.stdout);
    assert.equal(report.relation.agreement, 1);
    assert.equal(report.conceptKind.agreement, 1);
    assert.ok(Math.abs(report.strictEndpoint.agreement - (1 / 3)) < 1e-12);
    assert.equal(report.gates.stable, true);

    const prose = {
      items: [{
        evidenceId: 'dated',
        action: 'label',
        quote: 'The agreement is effective 2026-04-01.',
        relation: 'valid_after',
        from: 'agreement',
        fromKind: 'agreement',
        to: 'effective-date',
        toKind: 'effective-date',
        requirements: ['temporal-bound'],
        validFrom: '2020-07-01',
      }],
    };
    writeFileSync(path.join(dir, 'prose.json'), JSON.stringify(prose));
    const normalized = run([
      'kar', 'benchmark', 'annotate',
      '--packet', packetPath,
      '--decisions', path.join(dir, 'prose.json'),
      '--out', path.join(dir, 'prose-out.json'),
      '--role', 'human',
      '--reviewer-id', 'reviewer-a',
    ]);
    assert.notEqual(normalized.status, 0);
    assert.match(normalized.stderr, /validFrom/);

    const goldDecisions = {
      items: [{
        evidenceId: 'pay',
        quote: 'The customer shall pay the monthly fee.',
        relation: 'requires',
        from: 'agreement',
        fromKind: 'agreement',
        to: 'pay-fee',
        toKind: 'payment',
        requirements: ['payment-duty'],
      }],
    };
    writeFileSync(path.join(dir, 'gold-decisions.json'), JSON.stringify(goldDecisions));
    const machine = run([
      'kar', 'benchmark', 'adjudicate',
      '--packet', packetPath,
      '--a', out,
      '--b', passB,
      '--decisions', path.join(dir, 'gold-decisions.json'),
      '--out', path.join(dir, 'gold.json'),
      '--role', 'model-assistant',
      '--reviewer-id', 'openchat:latest',
    ]);
    assert.equal(machine.status, 0, machine.stderr || machine.stdout);
    const gold = JSON.parse(readFileSync(path.join(dir, 'gold.json'), 'utf8'));
    assert.equal(gold.humanAdjudicator, false);
    assert.equal(gold.releaseGold, false);
    assert.equal(gold.items[0].quote, 'The customer shall pay the monthly fee.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kar benchmark rejects prototype domains, malformed JSON, and invalid dates or authority', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kar-benchmark-guard-'));
  const quote = 'Effective 2024-02-29, bad 2026-02-31/2026-02-29, ref 12026-04-019, authority 1eeee25.';
  const pkt = { format: 'kar-annotation-packet-1', documentId: 'guide-example', domain: 'contracts', blocks: [{ evidenceId: 'dated', text: quote }] };
  const write = (name, val) => { const f = path.join(dir, name); writeFileSync(f, JSON.stringify(val)); return f; };
  const annotate = (p, d, out) => run(['kar', 'benchmark', 'annotate', '--packet', p, '--decisions', d, '--out', path.join(dir, out), '--role', 'human', '--reviewer-id', 'reviewer-a']);
  try {
    const emptyDec = write('empty.json', { items: [] });
    const pktFile = write('packet.json', pkt);
    const nullFile = write('null.json', null);
    for (const domain of ['constructor', 'toString', 'valueOf', '__proto__']) {
      const res = annotate(write(`pkt-${domain}.json`, { ...pkt, domain }), emptyDec, `out-${domain}.json`);
      assert.notEqual(res.status, 0, domain);
      assert.match(res.stderr, /domain is invalid/, domain);
      assert.equal(existsSync(path.join(dir, `out-${domain}.json`)), false);
    }
    const falsyRes = annotate(write('pkt-falsy.json', { ...pkt, gold: false, proposals: null }), emptyDec, 'out-falsy.json');
    assert.notEqual(falsyRes.status, 0);
    assert.match(falsyRes.stderr, /producer or answer-key fields/);

    assert.match(annotate(nullFile, emptyDec, 'out-np.json').stderr, /Packet format must be kar-annotation-packet-1/);
    assert.match(annotate(pktFile, nullFile, 'out-nd.json').stderr, /Decisions file must be a JSON object with an items array/);
    assert.match(run(['kar', 'benchmark', 'agreement', '--a', nullFile, '--b', nullFile]).stderr, /Annotation file format is not recognized/);
    for (const [name, items] of [['null-item', [null]], ['num-req', [{ evidenceId: 'dated', requirements: 123 }]], ['str-req', [{ evidenceId: 'dated', requirements: 'ab' }]]]) {
      const badPass = write(`pass-${name}.json`, { format: 'kar-annotation-pass-1', documentId: 'guide-example', items });
      const ag = run(['kar', 'benchmark', 'agreement', '--a', badPass, '--b', badPass]);
      assert.notEqual(ag.status, 0, name);
      assert.match(ag.stderr, /Each annotation item must be a JSON object/, name);
    }
    const okPass = write('ok-pass.json', { format: 'kar-annotation-pass-1', documentId: 'guide-example', role: 'human', reviewerId: 'rev-a', human: true, items: [] });
    const badAdj = run(['kar', 'benchmark', 'adjudicate', '--packet', pktFile, '--a', okPass, '--b', okPass, '--decisions', write('null-dec-item.json', { items: [null] }), '--out', path.join(dir, 'gold-bad.json'), '--role', 'human-adjudicator', '--reviewer-id', 'judge-1']);
    assert.notEqual(badAdj.status, 0);
    assert.match(badAdj.stderr, /Each decision must be a JSON object/);
    assert.equal(existsSync(path.join(dir, 'gold-bad.json')), false);

    const base = { evidenceId: 'dated', action: 'label', quote, relation: 'valid_after', from: 'agreement', fromKind: 'agreement', to: 'effective-date', toKind: 'effective-date', requirements: ['temporal-bound'] };
    for (const [k, patch, re] of [
      ['cal', { validFrom: '2026-02-31' }, /validFrom must be an ISO date/],
      ['nonleap', { validFrom: '2026-02-29' }, /validFrom must be an ISO date/],
      ['sub', { validFrom: '2026-04-01' }, /validFrom must be an ISO date/],
      ['auth', { authority: 1e25 }, /Numeric authority must be an integer/],
    ]) {
      const res = annotate(pktFile, write(`dec-${k}.json`, { items: [{ ...base, ...patch }] }), `out-${k}.json`);
      assert.notEqual(res.status, 0, k);
      assert.match(res.stderr, re, k);
      assert.equal(existsSync(path.join(dir, `out-${k}.json`)), false);
    }
    const leap = annotate(pktFile, write('dec-leap.json', { items: [{ ...base, validFrom: '2024-02-29' }] }), 'out-leap.json');
    assert.equal(leap.status, 0, leap.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('version, demo, and conformance', () => {
  const version = run(['--version']);
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, /@knolo\/cli 6\.2\.14(?!-)/);
  assert.match(version.stdout, /@knolo\/core 6\.2\.8(?!-)/);
  const conformance = run(['kar', 'conformance']);
  assert.equal(conformance.status, 0, conformance.stderr || conformance.stdout);
  assert.match(conformance.stdout, /support SATISFIED/);
  assert.match(conformance.stdout, /abstention UNSATISFIED_EVIDENCE_REQUIREMENTS/);
  assert.match(conformance.stdout, /tamper-rejection KAR_RESULT_MISMATCH/);
  const demo = run(['kar', 'demo']);
  assert.equal(demo.status, 0, demo.stderr || demo.stdout);
  assert.match(demo.stdout, /contracts SATISFIED support\+opposition/);
  assert.match(demo.stdout, /policy SATISFIED rule\+exception/);
  assert.match(demo.stdout, /operations UNSATISFIED_EVIDENCE_REQUIREMENTS missing-permit/);
  assert.match(demo.stdout, /VERIFIED/);
});

test('kar CLI rejects unknown options before missing-value checks', () => {
  for (const [args, pattern] of [
    [['kar', 'evaluate', '--bogus'], /Unknown kar option "--bogus"/],
    [['kar', 'evaluate', '--bogus', 'value'], /Unknown kar option "--bogus"/],
    [['kar', 'evaluate', '--__proto__', 'value'], /Unknown kar option "--__proto__"/],
  ]) {
    const res = run(args);
    assert.notEqual(res.status, 0, `${args.join(' ')} should fail`);
    assert.match(res.stderr, pattern);
  }
});

test('kar benchmark enforces forbidden falsy flags, word-bound authority, adjudicate actions, human checks, and collision-free comparison', async () => {
  const { comparePasses, runKarBenchmark } = await import('../bin/kar-benchmark.mjs');

  assert.throws(() => runKarBenchmark('annotate', {}), /arguments must be an array/);
  assert.throws(() => runKarBenchmark(['annotate'], null), /flags must be an object/);
  assert.throws(() => runKarBenchmark(['annotate'], { proposals: '' }), /Refusing --proposals/);
  assert.throws(() => runKarBenchmark(['annotate'], { gold: false }), /Refusing --gold/);

  // Collision-free keys (\t and comma) and dense validation in comparePasses
  const tabLeft = {
    documentId: 'doc-1',
    role: 'human',
    reviewerId: 'alice',
    human: true,
    items: [{ evidenceId: 'a\tb', relation: 'c', fromKind: 'd', toKind: 'e', requirements: ['x,y'] }],
  };
  const tabRight = {
    documentId: 'doc-1',
    role: 'human',
    reviewerId: 'gpt-4o',
    human: true,
    items: [{ evidenceId: 'a', relation: 'b\tc', fromKind: 'd', toKind: 'e', requirements: ['x', 'y'] }],
  };
  const cmp = comparePasses(tabLeft, tabRight);
  assert.equal(cmp.relation.hit, 0);
  assert.equal(cmp.requirements.hit, 0);
  assert.equal(cmp.gates.stable, false);
  assert.equal(cmp.humanA, true);
  assert.equal(cmp.humanB, false);

  const sparse = new Array(1);
  assert.throws(() => comparePasses({ items: sparse }, { items: [] }), /Each annotation item must be a JSON object/);
  assert.throws(() => comparePasses(null, { items: [] }), /Annotation passes must be objects/);

  const dir = mkdtempSync(path.join(tmpdir(), 'kar-benchmark-harden-'));
  const write = (name, val) => { const f = path.join(dir, name); writeFileSync(f, JSON.stringify(val)); return f; };
  try {
    const quote = 'Subauthority 5 applies. The customer shall pay the monthly fee.';
    const pkt = write('packet.json', {
      format: 'kar-annotation-packet-1',
      documentId: 'doc-1',
      domain: 'contracts',
      blocks: [{ evidenceId: 'b1', text: quote }],
    });
    const baseItem = {
      evidenceId: 'b1',
      action: 'label',
      quote,
      relation: 'requires',
      from: 'agreement',
      fromKind: 'agreement',
      to: 'pay-fee',
      toKind: 'payment',
      requirements: ['payment-duty'],
    };
    const subAuth = run([
      'kar', 'benchmark', 'annotate',
      '--packet', pkt,
      '--decisions', write('subauth.json', { items: [{ ...baseItem, authority: 5 }] }),
      '--out', path.join(dir, 'subauth-out.json'),
      '--role', 'human',
      '--reviewer-id', 'alice',
    ]);
    assert.notEqual(subAuth.status, 0);
    assert.match(subAuth.stderr, /Numeric authority/);

    const spoofPass = write('spoof.json', {
      format: 'kar-annotation-pass-1',
      documentId: 'doc-1',
      role: 'model-assistant',
      reviewerId: 'gpt-4o',
      human: true,
      items: [],
    });
    const adjOut = path.join(dir, 'adj.json');
    const adjSkip = run([
      'kar', 'benchmark', 'adjudicate',
      '--packet', pkt,
      '--a', spoofPass,
      '--b', spoofPass,
      '--decisions', write('adj-skip.json', { items: [{ evidenceId: 'b1', action: 'skip' }] }),
      '--out', adjOut,
      '--role', 'human-adjudicator',
      '--reviewer-id', 'judge-a',
    ]);
    assert.equal(adjSkip.status, 0, adjSkip.stderr);
    const gold = JSON.parse(readFileSync(adjOut, 'utf8'));
    assert.equal(gold.items.length, 0);
    assert.equal(gold.passA.human, false);
    assert.equal(gold.passB.human, false);

    const adjBad = run([
      'kar', 'benchmark', 'adjudicate',
      '--packet', pkt,
      '--a', spoofPass,
      '--b', spoofPass,
      '--decisions', write('adj-bad.json', { items: [{ ...baseItem, action: 'bogus' }] }),
      '--out', path.join(dir, 'adj-bad-out.json'),
      '--role', 'human-adjudicator',
      '--reviewer-id', 'judge-a',
    ]);
    assert.notEqual(adjBad.status, 0);
    assert.match(adjBad.stderr, /Unknown annotation action/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Each is a different V8 message: cut off, a bare word, a single-quoted key,
// a trailing comma, text after the value, a lone quote, and a comment.
const BROKEN_JSON = [
  ['cut.json', '{"a": 1'],
  ['word.json', 'graph'],
  ['quote.json', "{'a': 1}"],
  ['comma.json', '{"a": 1,}'],
  ['extra.json', '{"a": 1} oops'],
  ['lone.json', '"'],
  ['comment.json', '// leading comment\n{"a": 1}'],
];

test('readBoundedJson names the file when its text is not JSON', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-json-'));
  try {
    for (const [name, text] of BROKEN_JSON) {
      const file = path.join(dir, name);
      writeFileSync(file, text);
      assert.throws(
        () => readBoundedJson(file),
        (error) =>
          error.message === `KAR_INPUT_NOT_JSON: ${file} is not JSON.` &&
          error.cause instanceof SyntaxError,
        name
      );
    }
    // An empty file is the shortest broken input.
    const empty = path.join(dir, 'empty.json');
    writeFileSync(empty, '');
    assert.throws(
      () => readBoundedJson(empty),
      (error) => error.message === `KAR_INPUT_NOT_JSON: ${empty} is not JSON.`
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseJsonText keeps the caller path and only wraps syntax errors', () => {
  for (const [text, value] of [
    ['{"a":1}', { a: 1 }],
    ['[1,2]', [1, 2]],
    ['42', 42],
    ['null', null],
    ['"x"', 'x'],
    ['true', true],
    [' \n{"a":[{}]} ', { a: [{}] }],
  ]) {
    assert.deepEqual(parseJsonText(text, 'plan.json'), value, text);
  }
  // The wrapper is a plain Error, not a SyntaxError, and keeps V8's on cause.
  assert.throws(
    () => parseJsonText('{', 'graph.json'),
    (caught) =>
      caught.message === 'KAR_INPUT_NOT_JSON: graph.json is not JSON.' &&
      caught.name === 'Error' &&
      caught.cause instanceof SyntaxError
  );
});

test('valid files, a byte-order mark, a missing file and a directory are unchanged', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-json-'));
  try {
    const good = path.join(dir, 'good.json');
    writeFileSync(good, '\ufeff{"name":"caf\u00e9 \u20ac \u{1F600}"}');
    assert.deepEqual(readBoundedJson(good), { name: 'caf\u00e9 \u20ac \u{1F600}' });
    // Not a JSON problem: these keep their own errors.
    assert.throws(
      () => readBoundedJson(path.join(dir, 'missing.json')),
      (error) => error.code === 'ENOENT' && !error.message.includes('KAR_INPUT')
    );
    assert.throws(
      () => readBoundedJson(dir),
      (error) => error.message === `KAR_INPUT_NOT_A_FILE: ${dir}`
    );
    // The encoding error is still reported first: the text is never parsed.
    const badUtf8 = path.join(dir, 'bad-utf8.json');
    writeFileSync(badUtf8, Buffer.from('{"name":"a\xffb"}', 'latin1'));
    assert.throws(
      () => readBoundedJson(badUtf8),
      (error) => error.message.startsWith('KAR_INPUT_NOT_UTF8: ')
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kar verify names the result file it cannot parse', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-json-'));
  try {
    cpSync(manual, dir, { recursive: true });
    const query = readFileSync(path.join(dir, 'query.txt'), 'utf8').trim();
    const args = [
      'kar',
      'verify',
      '--image',
      'knowledge.knolo',
      '--graph',
      'knowledge.kar.json',
      '--plan',
      'plan.json',
      '--query',
      query,
      '--result',
      'result.json',
    ];
    const clean = run(args, dir);
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(clean.stdout.trim(), 'VERIFIED');

    writeFileSync(path.join(dir, 'result.json'), '{"ok": true,');
    const broken = run(args, dir);
    assert.equal(broken.status, 1);
    assert.equal(broken.stdout, '');
    assert.equal(
      broken.stderr.trim(),
      'knolo: KAR_INPUT_NOT_JSON: result.json is not JSON.'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('kar verify names the one broken file out of four JSON inputs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-json-'));
  try {
    cpSync(manual, dir, { recursive: true });
    const query = readFileSync(path.join(dir, 'query.txt'), 'utf8').trim();
    writeFileSync(path.join(dir, 'plan.json'), 'not a plan');
    const broken = run(
      [
        'kar',
        'verify',
        '--image',
        'knowledge.knolo',
        '--graph',
        'knowledge.kar.json',
        '--plan',
        'plan.json',
        '--query',
        query,
        '--result',
        'result.json',
      ],
      dir
    );
    assert.equal(broken.status, 1);
    assert.equal(
      broken.stderr.trim(),
      'knolo: KAR_INPUT_NOT_JSON: plan.json is not JSON.'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
