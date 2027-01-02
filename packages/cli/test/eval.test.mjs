import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bindVerifiedAnswer } from '../bin/receipt.mjs';
import { runEvalCli, scoreQuestion } from '../bin/eval.mjs';

const core = await import(
  pathToFileURL(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../core/dist/index.js'
    )
  ).href
);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function imageWith(text) {
  return core.createKnowledgeImageV5({
    actor: 'eval-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/retention/SKILL.md' },
      },
    ],
  });
}

test('eval scoring covers correct, wrong, abstention, ungraded, and missing', () => {
  const question = {
    id: 'q1',
    question: 'How long?',
    expectedAnswer: 'seven years',
    acceptedAnswers: ['kept for seven years'],
    expectedSources: ['skills/retention/SKILL.md'],
    abstain: false,
  };
  assert.equal(
    scoreQuestion(question, {
      id: 'q1',
      answer: 'kept for seven years',
      abstained: false,
      citations: ['skills/retention/SKILL.md'],
    }).grade,
    'correct'
  );
  assert.equal(
    scoreQuestion(question, {
      id: 'q1',
      answer: 'thirty days',
      abstained: false,
      citations: [],
    }).grade,
    'wrong'
  );
  assert.equal(
    scoreQuestion(
      { ...question, abstain: true, expectedAnswer: '' },
      { id: 'q1', answer: '', abstained: true, citations: [] }
    ).grade,
    'correct-abstention'
  );
  assert.equal(
    scoreQuestion(question, {
      id: 'q1',
      answer: 'maybe',
      abstained: false,
      ungraded: true,
      citations: [],
    }).grade,
    'ungraded'
  );
  assert.equal(scoreQuestion(question, null).grade, 'missing');
});

test('eval run and compare write a deterministic report and reject mismatched sets', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-eval-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(dir, { recursive: true, force: true });
  });
  const image = imageWith(
    'Closed matter files stay in the firm archive for seven years after the close date.'
  );
  const packPath = path.join(dir, 'skills.v5');
  await writeFile(packPath, image.bytes);
  const questions = {
    version: 'knolo-eval-questions-v1',
    questions: [
      {
        id: 'retention',
        question: 'closed matter files archive',
        expectedAnswer: 'seven years',
        acceptedAnswers: [
          'Closed matter files stay in the firm archive for seven years after the close date.',
        ],
        expectedSources: ['skills/retention/SKILL.md'],
        abstain: false,
      },
      {
        id: 'abstain',
        question: 'xylophonequasar nebulaflux treaty withholding',
        expectedAnswer: '',
        expectedSources: [],
        abstain: true,
      },
    ],
  };
  const questionsPath = path.join(dir, 'questions.json');
  await writeFile(questionsPath, `${JSON.stringify(questions, null, 2)}\n`);
  const afterPath = path.join(dir, 'after.json');
  await runEvalCli(
    [
      'run',
      '--questions',
      questionsPath,
      '--pack',
      packPath,
      '--out',
      afterPath,
    ],
    { core, cwd: dir, print: () => {} }
  );
  const after = JSON.parse(await readFile(afterPath, 'utf8'));
  assert.equal(after.version, 'knolo-eval-results-v1');
  assert.equal(after.results.length, 2);

  const before = {
    ...after,
    system: { label: 'baseline', model: null, pack: after.system.pack },
    results: [
      {
        id: 'retention',
        question: questions.questions[0].question,
        answer: 'thirty days',
        abstained: false,
        citations: [],
        receiptIds: [],
      },
      {
        id: 'abstain',
        question: questions.questions[1].question,
        answer: 'yes',
        abstained: false,
        citations: [],
        receiptIds: [],
      },
    ],
  };
  const beforePath = path.join(dir, 'before.json');
  await writeFile(beforePath, `${JSON.stringify(before, null, 2)}\n`);
  const outDir = path.join(dir, 'compare');
  await mkdir(outDir);
  const comparison = await runEvalCli(
    [
      'compare',
      '--questions',
      questionsPath,
      '--before',
      beforePath,
      '--after',
      afterPath,
      '--out',
      outDir,
    ],
    { core, cwd: dir, print: () => {} }
  );
  assert.equal(comparison.version, 'knolo-eval-comparison-v1');
  assert.ok(comparison.changes.improved.includes('retention'));
  const html = await readFile(path.join(outDir, 'comparison.html'), 'utf8');
  assert.match(html, /Knolo evaluation comparison/);
  assert.doesNotMatch(html, /https?:\/\//);

  const otherQuestions = {
    ...questions,
    questions: [{ ...questions.questions[0], id: 'other' }],
  };
  const otherPath = path.join(dir, 'other-questions.json');
  await writeFile(otherPath, `${JSON.stringify(otherQuestions, null, 2)}\n`);
  await assert.rejects(
    () =>
      runEvalCli(
        [
          'compare',
          '--questions',
          otherPath,
          '--before',
          beforePath,
          '--after',
          afterPath,
          '--out',
          path.join(dir, 'compare-mismatch'),
        ],
        { core, cwd: dir, print: () => {} }
      ),
    /Question set digest does not match/
  );
});

test('knolo eval --help is not required; unknown eval action prints usage', () => {
  const result = spawnSync(process.execPath, [cliPath, 'eval'], {
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /knolo eval run/);
});

test('portable eval evidence replays both sides, including no hits, without trusting reported scores', async (t) => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'eval proof '));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const save = (name, value) =>
    writeFile(path.join(cwd, name), JSON.stringify(value));
  const cli = (...args) => runEvalCli(args, { cwd, core, print: () => {} });
  const questions = [
    {
      id: 'policy',
      question: '  archive   years ',
      expectedAnswer: 'forty',
      expectedSources: ['skills/retention/SKILL.md'],
    },
    { id: 'empty', question: 'xyzzyunknown', abstain: true },
    { id: 'multiple', question: 'archive', expectedAnswer: 'seven' },
  ];
  await save('questions.json', {
    version: 'knolo-eval-questions-v1',
    questions,
  });
  const data = core.createKnowledgeImageV5({
    actor: 'test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Private example Québec archive for seven years.'),
        meta: { path: 'skills/retention/SKILL.md' },
      },
      {
        kind: 'chunk',
        bytes: Buffer.from('Second archive shelf.'),
        meta: { path: 'other' },
      },
    ],
  });
  await writeFile(path.join(cwd, 'pack.v5'), data.bytes);
  const cmd = [
    'run',
    '--questions',
    'questions.json',
    '--pack',
    'pack.v5',
    '--out',
  ];
  const plain = await cli(...cmd, 'plain.json');
  assert.equal(plain.results[0].evidence, undefined);
  const issued = await cli(...cmd, 'issued.json', '--with-evidence');
  const [first, empty, multiple] = issued.results;
  assert.ok(empty.abstained);
  assert.equal(multiple.citations.length, 2);
  assert.equal(first.evidence.bundle.receipt.caller, undefined);
  assert.equal(first.evidence.binding.version, 'knolo-verified-answer-v2');
  const compare = (file, out, ...args) =>
    cli(
      'compare',
      '--questions',
      'questions.json',
      '--before',
      'issued.json',
      '--after',
      file,
      '--out',
      out,
      ...args
    );
  const after = ['--verify-after', 'pack.v5'];
  const result = await compare(
    'issued.json',
    'good',
    ...after,
    '--verify-before',
    'pack.v5'
  );
  assert.equal(result.questions[0].after.grade, 'wrong');
  assert.equal(result.questions[1].after.grade, 'correct-abstention');
  for (const [i, q] of result.questions.entries()) {
    for (const side of ['before', 'after']) {
      assert.deepEqual(q[side].evidence, {
        status: 'verified',
        receiptId: issued.results[i].receiptIds[0],
      });
    }
  }
  const html = await readFile(
    path.join(cwd, 'good', 'comparison.html'),
    'utf8'
  );
  assert.match(html, /Evidence verified/);
  assert.doesNotMatch(html, /Private example|callerCommitment/);
  assert.deepEqual(
    JSON.parse(
      html.split('id="knolo-eval-comparison-data">')[1].split('</script>')[0]
    ),
    result
  );
  const unchecked = await compare('plain.json', 'legacy');
  assert.equal(unchecked.questions[0].before.evidence.status, 'unchecked');
  assert.equal(unchecked.questions[0].after.evidence, undefined);
  // Check the embedded binding with the existing independent CLI command.
  await save('v2.json', first.evidence.binding);
  await writeFile(path.join(cwd, 'answer.txt'), first.answer);
  await writeFile(
    path.join(cwd, 'receipt.json'),
    JSON.stringify(first.evidence.bundle, null, 2) + '\n'
  );
  const checked = spawnSync(
    process.execPath,
    [
      cliPath,
      'receipt',
      'cite',
      '--verify-answer',
      'v2.json',
      '--answer',
      'answer.txt',
      '--receipt',
      'receipt.json',
      '--pack',
      'pack.v5',
    ],
    { cwd, encoding: 'utf8' }
  );
  assert.equal(checked.status, 0, checked.stderr);

  for (const [mutate, reason] of [
    [
      (r) => {
        delete r.results[0].evidence;
      },
      /missing evidence/,
    ],
    [
      (r) => {
        r.results[0].receiptIds = [];
      },
      /unexpected receipt/,
    ],
    [
      (r) => {
        r.system.pack.stateRoot = 'other';
      },
      /pack pin/,
    ],
    [
      (r) => {
        r.results[1].abstained = false;
      },
      /abstention/,
    ],
    [
      (r) => {
        r.results[2].citations.reverse();
      },
      /citations/,
    ],
    [
      (r) => {
        r.results[0].evidence.binding.answerSha256 = 'edited';
      },
      /binding/,
    ],
    [
      (r) => {
        r.results[0].evidence.bundle.receipt.returned[0].end--;
      },
      /replay failed/,
    ],
    [
      (r) => {
        r.results[0].evidence = r.results[1].evidence;
        r.results[0].receiptIds = r.results[1].receiptIds;
      },
      /different question/,
    ],
    [
      (r) => {
        r.results[0] = r.results[1];
      },
      /duplicate ID/,
    ],
    [
      (r) => {
        r.results.pop();
      },
      /one result/,
    ],
    [
      (r) => {
        const row = r.results[0],
          { bundle } = row.evidence;
        row.answer = 'forty';
        const raw = Buffer.from(JSON.stringify(bundle, null, 2) + '\n');
        row.evidence.binding = bindVerifiedAnswer(
          [{ bundle, raw }],
          row.answer
        );
      },
      /differ from returned passages/,
    ],
  ]) {
    const copy = structuredClone(issued);
    mutate(copy);
    await save('modified.json', copy);
    await assert.rejects(compare('modified.json', 'failed', ...after), reason);
    await assert.rejects(
      readFile(path.join(cwd, 'failed', 'comparison.json')),
      { code: 'ENOENT' }
    );
  }
  await writeFile(path.join(cwd, 'other.v5'), imageWith('unrelated').bytes);
  await assert.rejects(
    compare('issued.json', 'mismatch', '--verify-before', 'other.v5'),
    /Cannot verify before/
  );
});
