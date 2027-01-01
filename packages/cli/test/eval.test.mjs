import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

test('exact matches whole labels and accepted spellings after trimming', () => {
  for (const [expectedAnswer, answer] of [
    ['POSSIBLE', 'IMPOSSIBLE'],
    ['1', '10'],
    ['-5', '5'],
    ['1/5', '1.5'],
    ['A', 'a'],
    ['X  Y', 'X Y'],
    ['合格', '不合格'],
    ['++', '--'],
  ]) {
    const q = { expectedAnswer, abstain: false };
    const r = { answer, abstained: false };
    assert.equal(scoreQuestion(q, r, undefined, 'exact').grade, 'wrong');
    assert.equal(
      scoreQuestion({ ...q, acceptedAnswers: [answer] }, r, undefined, 'exact')
        .grade,
      'correct'
    );
  }
  const q = { expectedAnswer: '7', abstain: false, expectedSources: ['card'] };
  const r = { answer: ' 7\n', abstained: false };
  const exact = (result, judgment) =>
    scoreQuestion(q, result, judgment, 'exact');
  assert.deepEqual(exact(r), { grade: 'correct', citationHit: false });
  assert.equal(exact({ ...r, answer: ' ' }).grade, 'missed-answer');
  assert.equal(exact(r, 'wrong').grade, 'wrong');
  assert.equal(exact({ ...r, ungraded: true }).grade, 'ungraded');
  assert.equal(exact(undefined).grade, 'missing');
  assert.equal(
    scoreQuestion({ ...q, abstain: true }, r, undefined, 'exact').grade,
    'unsupported-answer'
  );
  const passage = { ...r, answer: 'Keep for 7 years.' };
  assert.equal(scoreQuestion(q, passage).grade, 'correct');
  assert.equal(exact(passage).grade, 'wrong');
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

  // Both sides use the same matching rule. Reuse the real question digest.
  const input = async (file, answer) => {
    const name = path.join(dir, file);
    await writeFile(
      name,
      JSON.stringify({
        ...after,
        results: [
          { ...after.results[0], answer, abstained: false },
          after.results[1],
        ],
      })
    );
    return name;
  };
  const args = [
    'eval',
    'compare',
    '--questions',
    questionsPath,
    '--before',
    await input('before-short.json', 'seventy-seven years'),
    '--after',
    await input('after-short.json', 'seven years'),
    '--out',
  ];
  const compare = (out, ...options) =>
    spawnSync(
      process.execPath,
      [cliPath, ...args, path.join(dir, out), ...options],
      { encoding: 'utf8' }
    );
  const report = async (out) =>
    JSON.parse(await readFile(path.join(dir, out, 'comparison.json'), 'utf8'));
  const plain = compare('plain');
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal((await report('plain')).questions[0].change, 'unchanged');
  const strict = compare('exact', '--match', 'exact');
  assert.equal(strict.status, 0, strict.stderr);
  const exact = await report('exact');
  assert.equal(exact.questions[0].before.grade, 'wrong');
  assert.equal(exact.questions[0].after.grade, 'correct');
  assert.deepEqual(exact.changes.improved, ['retention']);
  assert.match(exact.note, /--match exact/);
  assert.match(
    await readFile(path.join(dir, 'exact', 'comparison.html'), 'utf8'),
    /--match exact/
  );
  const invalid = compare('invalid', '--match', 'approximate');
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr + invalid.stdout, /--match/);
  await assert.rejects(report('invalid'), { code: 'ENOENT' });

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
