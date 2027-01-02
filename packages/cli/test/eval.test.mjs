import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

// In this repository eval finds the sibling folder. An installed CLI only has
// what its package.json declares.
test('the package that eval loads is a declared dependency', async () => {
  const manifest = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8')
  );
  assert.ok(manifest.dependencies['@knolo/tools']);
});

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

test('eval compare includes missing questions in accuracy but excludes ungraded', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo-eval-accuracy-'));
  t.after(async () => {
    const { rm } = await import('node:fs/promises');
    await rm(dir, { recursive: true, force: true });
  });

  // Alphabetical key order matches the question-set canonical JSON format.
  const questions = {
    questions: [
      { abstain: true, id: 'q1', question: 'No answer?' },
      { abstain: false, expectedAnswer: 'two', id: 'q2', question: 'Second?' },
      { abstain: false, expectedAnswer: 'three', id: 'q3', question: 'Third?' },
    ],
    version: 'knolo-eval-questions-v1',
  };
  const questionSetSha256 = createHash('sha256')
    .update(JSON.stringify(questions))
    .digest('hex');
  await writeFile(path.join(dir, 'questions.json'), JSON.stringify(questions));
  const compare = async (before, after, out) => {
    for (const [name, results] of [
      ['before.json', before],
      ['after.json', after],
    ]) {
      await writeFile(
        path.join(dir, name),
        JSON.stringify({
          version: 'knolo-eval-results-v1',
          questionSetSha256,
          results,
        })
      );
    }
    return runEvalCli(
      [
        'compare',
        '--questions',
        'questions.json',
        '--before',
        'before.json',
        '--after',
        'after.json',
        '--out',
        out,
      ],
      { cwd: dir, print: () => {} }
    );
  };
  const abstention = { id: 'q1', answer: '', abstained: true };
  const ungraded = {
    id: 'q3',
    answer: 'uncertain',
    abstained: false,
    ungraded: true,
  };
  const comparison = await compare(
    [abstention, ungraded],
    [abstention, { id: 'q2', answer: 'two', abstained: false }, ungraded],
    'report'
  );
  assert.equal(comparison.before.accuracy, 0.5);
  assert.equal(comparison.before.missing, 1);
  assert.equal(comparison.before.ungraded, 1);
  assert.equal(comparison.before.correctAbstentions, 1);
  assert.equal(comparison.after.accuracy, 1);
  assert.equal(comparison.after.missing, 0);
  assert.equal(comparison.after.ungraded, 1);
  assert.equal(comparison.after.correctAbstentions, 1);
  assert.deepEqual(comparison.changes.improved, ['q2']);
  const html = await readFile(path.join(dir, 'report/comparison.html'), 'utf8');
  assert.match(html, /Before accuracy: 0\.5\. After accuracy: 1\./);

  const empty = await compare(
    [],
    questions.questions.map(({ id }) => ({ ...ungraded, id })),
    'empty-report'
  );
  assert.equal(empty.before.accuracy, 0);
  assert.equal(empty.before.missing, 3);
  assert.equal(empty.after.accuracy, 0);
  assert.equal(empty.after.ungraded, 3);
});

test('knolo eval --help is not required; unknown eval action prints usage', () => {
  const result = spawnSync(process.execPath, [cliPath, 'eval'], {
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, /knolo eval run/);
});
