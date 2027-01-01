import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { collectEvidence, verifyEvalSide } from './eval-evidence.mjs';

const QUESTIONS_VERSION = 'knolo-eval-questions-v1';
const RESULTS_VERSION = 'knolo-eval-results-v1';
const COMPARISON_VERSION = 'knolo-eval-comparison-v1';
const DATA_ID = 'knolo-eval-comparison-data';

export function evalUsage() {
  return `Usage: knolo eval run --questions <file> --pack <image.v5> --out <file> [--policy <policy.json>] [--label <text>] [--with-evidence]
       knolo eval compare --questions <file> --before <results.json> --after <results.json> --out <dir> [--judgments <file>] [--verify-before <image.v5>] [--verify-after <image.v5>]

Runs a fixed knolo-eval-questions-v1 set against a local pack, or compares two result files.
Baseline results can be imported from a matching JSON file. Default runs stay local and do not call a model.
Use --with-evidence to include redacted receipts and answer bindings. Compare with --verify-before or --verify-after to check a side against a trusted local image.
Scoring is deterministic: correct, wrong, correct abstention, missed answer, unsupported answer, missing, or ungraded.
A mismatched question set fails. Missing results are missing, not correct.
HTML output is self-contained and escaped. Measurements apply only to the supplied question set.`;
}

export async function runEvalCli(args, options = {}) {
  const action = args[0];
  if (action === 'run') return runEval(args.slice(1), options);
  if (action === 'compare') return compareEval(args.slice(1), options);
  throw new Error(evalUsage());
}

async function runEval(args, options) {
  const flags = parseFlags(args, [
    'questions',
    'pack',
    'out',
    'policy',
    'label',
    'with-evidence',
  ]);
  if (!flags.questions || !flags.pack || !flags.out)
    throw new Error(evalUsage());
  const work = await mkdtemp(path.join(tmpdir(), 'knolo-eval-'));
  try {
    return await runOnPack(flags, options, work);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function runOnPack(flags, options, work) {
  const cwd = options.cwd ?? process.cwd();
  const core = requiredCore(options.core);
  const questionsPath = path.resolve(cwd, flags.questions);
  const packPath = path.resolve(cwd, flags.pack);
  const outPath = path.resolve(cwd, flags.out);
  if (existsSync(outPath)) {
    throw new Error(
      `Refusing to overwrite ${path.basename(outPath)}. Choose a new --out path.`
    );
  }
  const questions = await readQuestions(questionsPath);
  if (flags['with-evidence']) {
    const ids = questions.questions.map((q) => q?.id);
    if (
      !ids.length ||
      ids.some((id) => typeof id !== 'string' || !id.trim()) ||
      new Set(ids).size !== ids.length
    ) {
      throw new Error('Evidence requires nonempty, unique question IDs.');
    }
  }
  const bytes = await readFile(packPath);
  const image = core.mountKnowledgeImageV5(bytes);
  const byteSha256 = sha256(bytes);
  const policyPath = flags.policy
    ? path.resolve(cwd, flags.policy)
    : await writeTempPolicy(work);
  const tools = await loadTools();
  const auditDir = path.join(work, 'audit');
  await mkdir(auditDir, { recursive: true });
  const service = await tools.KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'eval',
        path: packPath,
        sha256: byteSha256,
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['eval'],
        principal: 'box:reader',
      },
    ],
  });
  const pathById = new Map(
    image.objects.map((object) => [object.id, object.meta?.path ?? null])
  );
  const startedAt = new Date().toISOString();
  const results = [];
  for (const question of questions.questions) {
    const search = await service.search(
      { query: question.question, limit: 5 },
      { agentId: 'eval', runId: question.id }
    );
    const hits = search.hits ?? [];
    const citations = [
      ...new Set(
        hits
          .map((hit) => pathById.get(hit.objectId))
          .filter((value) => typeof value === 'string' && value.length > 0)
      ),
    ];
    const abstained = hits.length === 0;
    const row = {
      id: question.id,
      question: question.question,
      answer: abstained ? '' : hits.map((hit) => hit.excerpt).join('\n'),
      abstained,
      citations,
      receiptIds: (search.receipts ?? []).map((item) => item.receiptId),
    };
    if (flags['with-evidence']) {
      row.evidence = await collectEvidence(row, {
        auditDir,
        policyPath,
        core,
        bytes,
      });
    }
    results.push(row);
  }
  const finishedAt = new Date().toISOString();
  const record = {
    version: RESULTS_VERSION,
    questionSetSha256: digestQuestions(questions),
    system: {
      label: flags.label ?? 'knolo',
      model: null,
      pack: { byteSha256, stateRoot: image.stateRoot },
    },
    startedAt,
    finishedAt,
    results,
  };
  await writeFile(outPath, `${JSON.stringify(record, null, 2)}\n`, {
    mode: 0o600,
    flag: 'wx',
  });
  (options.print ?? console.log)(
    JSON.stringify({
      ok: true,
      action: 'run',
      out: path.basename(outPath),
      questions: questions.questions.length,
    })
  );
  return record;
}

async function compareEval(args, options) {
  const flags = parseFlags(args, [
    'questions',
    'before',
    'after',
    'out',
    'judgments',
    'verify-before',
    'verify-after',
  ]);
  if (!flags.questions || !flags.before || !flags.after || !flags.out) {
    throw new Error(evalUsage());
  }
  const cwd = options.cwd ?? process.cwd();
  const questions = await readQuestions(path.resolve(cwd, flags.questions));
  const digest = digestQuestions(questions);
  const before = await readResults(path.resolve(cwd, flags.before));
  const after = await readResults(path.resolve(cwd, flags.after));
  if (
    before.questionSetSha256 !== digest ||
    after.questionSetSha256 !== digest
  ) {
    throw new Error(
      'Question set digest does not match the result files. Comparison stopped.'
    );
  }
  const judgments = flags.judgments
    ? JSON.parse(await readFile(path.resolve(cwd, flags.judgments), 'utf8'))
    : {};
  const comparison = buildComparison(questions, before, after, judgments);
  // Verify before creating either output. The reviewer supplies both paths.
  for (const [side, record] of [
    ['before', before],
    ['after', after],
  ]) {
    const image = flags['verify-' + side];
    const checked = image
      ? await verifyEvalSide(
          requiredCore(options.core),
          path.resolve(cwd, image),
          questions,
          record,
          side
        )
      : null;
    if (checked || record.results.some((row) => row?.evidence)) {
      for (const row of comparison.questions) {
        row[side].evidence = checked?.get(row.id) ?? { status: 'unchecked' };
      }
    }
  }
  const outDir = path.resolve(cwd, flags.out);
  await mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'comparison.json');
  const htmlPath = path.join(outDir, 'comparison.html');
  if (existsSync(jsonPath) || existsSync(htmlPath)) {
    throw new Error(
      'Refusing to overwrite comparison output. Choose a new --out directory.'
    );
  }
  const html = renderComparisonHtml(comparison);
  await writeFile(jsonPath, `${JSON.stringify(comparison, null, 2)}\n`, {
    mode: 0o600,
    flag: 'wx',
  });
  await writeFile(htmlPath, html, { mode: 0o600, flag: 'wx' });
  (options.print ?? console.log)(
    JSON.stringify({
      ok: true,
      action: 'compare',
      out: path.basename(outDir),
      improved: comparison.changes.improved.length,
      regressed: comparison.changes.regressed.length,
      unchanged: comparison.changes.unchanged.length,
    })
  );
  return comparison;
}

export function scoreQuestion(question, result, judgment) {
  if (!result) {
    return { grade: 'missing', citationHit: false };
  }
  if (judgment === 'ungraded' || result.ungraded === true) {
    return {
      grade: 'ungraded',
      citationHit: citationCoverage(question, result),
    };
  }
  if (typeof judgment === 'string' && judgment.length > 0) {
    return {
      grade: judgment,
      citationHit: citationCoverage(question, result),
    };
  }
  const citationHit = citationCoverage(question, result);
  if (question.abstain) {
    return {
      grade: result.abstained ? 'correct-abstention' : 'unsupported-answer',
      citationHit,
    };
  }
  if (result.abstained || !String(result.answer ?? '').trim()) {
    return { grade: 'missed-answer', citationHit };
  }
  if (answerMatches(question, result.answer)) {
    return { grade: 'correct', citationHit };
  }
  return { grade: 'wrong', citationHit };
}

function buildComparison(questions, before, after, judgments) {
  const beforeMap = indexResults(before);
  const afterMap = indexResults(after);
  const rows = [];
  for (const question of questions.questions) {
    const beforeScore = scoreQuestion(
      question,
      beforeMap.get(question.id),
      judgments[question.id]?.before ?? judgments[question.id]
    );
    const afterScore = scoreQuestion(
      question,
      afterMap.get(question.id),
      judgments[question.id]?.after ?? judgments[question.id]
    );
    rows.push({
      id: question.id,
      question: question.question,
      before: beforeScore,
      after: afterScore,
      change: classifyChange(beforeScore.grade, afterScore.grade),
    });
  }
  return {
    version: COMPARISON_VERSION,
    questionSetSha256: digestQuestions(questions),
    note: 'Measurements apply only to the supplied question set.',
    before: summarizeSide(before, rows, 'before'),
    after: summarizeSide(after, rows, 'after'),
    questions: rows,
    changes: {
      improved: rows
        .filter((row) => row.change === 'improved')
        .map((row) => row.id),
      regressed: rows
        .filter((row) => row.change === 'regressed')
        .map((row) => row.id),
      unchanged: rows
        .filter((row) => row.change === 'unchanged')
        .map((row) => row.id),
    },
  };
}

function summarizeSide(record, rows, side) {
  const grades = rows.map((row) => row[side].grade);
  const graded = grades.filter(
    (grade) => grade !== 'ungraded' && grade !== 'missing'
  );
  const correct = graded.filter(
    (grade) => grade === 'correct' || grade === 'correct-abstention'
  ).length;
  return {
    label: record.system?.label ?? side,
    model: record.system?.model ?? null,
    pack: record.system?.pack ?? null,
    startedAt: record.startedAt ?? null,
    finishedAt: record.finishedAt ?? null,
    accuracy: graded.length === 0 ? 0 : correct / graded.length,
    citationCoverage:
      rows.length === 0
        ? 0
        : rows.filter((row) => row[side].citationHit).length / rows.length,
    correctAbstentions: grades.filter((grade) => grade === 'correct-abstention')
      .length,
    wrongAnswers: grades.filter((grade) => grade === 'wrong').length,
    ungraded: grades.filter((grade) => grade === 'ungraded').length,
    missing: grades.filter((grade) => grade === 'missing').length,
  };
}

function classifyChange(before, after) {
  const rank = {
    correct: 3,
    'correct-abstention': 3,
    ungraded: 1,
    missing: 0,
    wrong: 0,
    'missed-answer': 0,
    'unsupported-answer': 0,
  };
  const delta = (rank[after] ?? 0) - (rank[before] ?? 0);
  if (delta > 0) return 'improved';
  if (delta < 0) return 'regressed';
  return 'unchanged';
}

function answerMatches(question, answer) {
  const normalized = normalizeAnswer(answer);
  const candidates = [
    question.expectedAnswer,
    ...(Array.isArray(question.acceptedAnswers)
      ? question.acceptedAnswers
      : []),
  ]
    .filter((value) => typeof value === 'string' && value.trim())
    .map(normalizeAnswer);
  if (candidates.some((candidate) => candidate === normalized)) return true;
  return candidates.some(
    (candidate) => candidate.length > 0 && normalized.includes(candidate)
  );
}

function citationCoverage(question, result) {
  const expected = Array.isArray(question.expectedSources)
    ? question.expectedSources
    : [];
  if (expected.length === 0) return true;
  const got = new Set(Array.isArray(result?.citations) ? result.citations : []);
  return expected.every((source) => got.has(source));
}

function indexResults(record) {
  const map = new Map();
  for (const item of record.results ?? []) {
    if (item && typeof item.id === 'string') map.set(item.id, item);
  }
  return map;
}

async function readQuestions(filePath) {
  const parsed = JSON.parse(await readFile(filePath, 'utf8'));
  if (
    parsed?.version !== QUESTIONS_VERSION ||
    !Array.isArray(parsed.questions)
  ) {
    throw new Error('Question set must be knolo-eval-questions-v1.');
  }
  return parsed;
}

async function readResults(filePath) {
  const parsed = JSON.parse(await readFile(filePath, 'utf8'));
  if (parsed?.version !== RESULTS_VERSION || !Array.isArray(parsed.results)) {
    throw new Error('Results must be knolo-eval-results-v1.');
  }
  return parsed;
}

function digestQuestions(questions) {
  return sha256(Buffer.from(canonicalJson(questions), 'utf8'));
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function normalizeAnswer(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderComparisonHtml(comparison) {
  function evidence(score) {
    const info = score.evidence;
    if (!info) return '';
    return info.status === 'verified'
      ? '<br>Evidence verified · <code>' +
          escapeHtml(info.receiptId) +
          '</code>'
      : '<br>Evidence unchecked';
  }
  const rows = comparison.questions
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.id)}</td>
        <td>${escapeHtml(row.question)}</td>
        <td>${escapeHtml(row.before.grade)}${evidence(row.before)}</td>
        <td>${escapeHtml(row.after.grade)}${evidence(row.after)}</td>
        <td>${escapeHtml(row.change)}</td>
      </tr>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Knolo evaluation comparison</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; color: #111; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ccc; padding: 0.4rem 0.6rem; text-align: left; }
  </style>
</head>
<body>
  <h1>Knolo evaluation comparison</h1>
  <p>${escapeHtml(comparison.note)}</p>
  <p>Before accuracy: ${escapeHtml(String(comparison.before.accuracy))}. After accuracy: ${escapeHtml(String(comparison.after.accuracy))}.</p>
  <p>Before ungraded: ${escapeHtml(String(comparison.before.ungraded))}. After ungraded: ${escapeHtml(String(comparison.after.ungraded))}.</p>
  ${comparison.questions.some((q) => q.before.evidence || q.after.evidence) ? '<p>Evidence checks reproduce retrieved text and citations. A verified answer can still be wrong.</p>' : ''}
  <table>
    <thead><tr><th>Id</th><th>Question</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <script type="application/json" id="${DATA_ID}">${JSON.stringify(comparison).replaceAll('<', '\\u003c')}</script>
</body>
</html>
`;
}

function parseFlags(args, names) {
  const flags = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith('--')) throw new Error(evalUsage());
    const name = arg.slice(2);
    if (!names.includes(name)) throw new Error(`Unknown option ${arg}.`);
    if (name.startsWith('verify-') && Object.hasOwn(flags, name))
      throw new Error('Specify ' + arg + ' only once.');
    if (name === 'with-evidence') {
      flags[name] = true;
      continue;
    }
    const value = args[index + 1];
    if (
      value === undefined ||
      value.startsWith('--') ||
      (name.startsWith('verify-') && !value.trim())
    ) {
      throw new Error(`${arg} requires a value.`);
    }
    flags[name] = value;
    index += 1;
  }
  return flags;
}

function requiredCore(core) {
  if (!core?.mountKnowledgeImageV5) {
    throw new Error('Could not load @knolo/core for knolo eval.');
  }
  return core;
}

async function loadTools() {
  const candidates = [
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../knolo-tools/dist/index.js'
    ),
    '@knolo/tools',
  ];
  let lastError;
  for (const candidate of candidates) {
    try {
      const href = candidate.startsWith('/')
        ? pathToFileURL(candidate).href
        : candidate;
      return await import(href);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error('Could not load @knolo/tools for knolo eval.');
}

async function writeTempPolicy(dir) {
  const policyPath = path.join(dir, 'policy.json');
  await writeFile(
    policyPath,
    `${JSON.stringify(
      {
        version: 1,
        default: 'deny',
        rules: [
          {
            effect: 'allow',
            action: 'query',
            principal: 'box:reader',
            kind: 'chunk',
          },
          {
            effect: 'allow',
            action: 'read',
            principal: 'box:reader',
            kind: 'chunk',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  return policyPath;
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
