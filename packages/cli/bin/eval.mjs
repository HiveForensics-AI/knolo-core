/** Checks the questions for `knolo eval`. `name` is used in errors. */
export function readQuestions(text, name) {
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error(`${name} is not valid JSON.`);
  }
  if (!isList(list)) throw new Error(`${name} must be a list of questions.`);
  if (!list.length) throw new Error(`${name} has no questions.`);
  return list.map((entry, index) => {
    const where = `Question ${index + 1} in ${name}`;
    const { question, source, ...others } = entry ?? {};
    if (typeof question !== 'string' || !question.trim())
      throw new Error(`${where} needs a "question" with text.`);
    const expected = isList(source) ? source : [source];
    if (!expected.every((item) => typeof item === 'string' && item))
      throw new Error(
        `${where} needs a "source": the source to find, a list of sources that all are right, or [] if nothing should be found.`
      );
    const [unknown] = Object.keys(others);
    if (unknown)
      throw new Error(`${where} has the unknown field "${unknown}".`);
    return { question, expected };
  });
}

// A value that cannot be inspected, such as a revoked Proxy, is not a list.
function isList(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

/**
 * Asks a pack each question. `search` returns the sources of the hits, best
 * first.
 */
export function evaluate(questions, search, topK) {
  const results = questions.map(({ question, expected }, index) => {
    let sources;
    try {
      sources = search(question, topK);
    } catch (error) {
      throw new Error(`Question ${index + 1} (${question}): ${error.message}`);
    }
    const position = sources.findIndex((source) => expected.includes(source));
    const rank = position < 0 ? null : position + 1;
    const found = expected.length ? rank !== null : !sources.length;
    return { question, expected, found, rank, sources };
  });
  const found = results.filter((result) => result.found).length;
  const ranked = results.filter((result) => result.expected.length);
  const sum = ranked.reduce(
    (total, { rank }) => total + (rank ? 1 / rank : 0),
    0
  );
  return {
    questions: results.length,
    found,
    hitRate: rounded(found / results.length),
    meanReciprocalRank: ranked.length ? rounded(sum / ranked.length) : null,
    results,
  };
}

export function formatReport({ topK, baseline, notInPack, ...report }) {
  const lines = [`Found ${summary(report, ` in the top ${topK}`)}`];
  if (baseline) lines.push(`Baseline: ${summary(baseline)}`);
  const list = (title, results, format) => {
    if (results.length) lines.push('', `${title}:`, ...results.flatMap(format));
  };
  list(
    'Not found',
    report.results.filter((result) => !result.found),
    ({ question, expected, sources }) => [
      `  ${question}`,
      `    expected ${expected.join(' or ') || 'nothing'}`,
      `    got ${[...new Set(sources)].join(', ') || 'nothing'}`,
    ]
  );
  if (notInPack.length)
    lines.push('', `Not in the pack: ${notInPack.join(', ')}`);
  if (baseline) {
    const change = ({ question, ...result }) =>
      `  ${question}: ${place(result.baselineFound, result.baselineRank)} -> ${place(result.found, result.rank)}`;
    const compared = report.results.map((result) => ({
      result,
      change:
        score(result.found, result.rank) -
        score(result.baselineFound, result.baselineRank),
    }));
    const changed = (sign) =>
      compared
        .filter((item) => Math.sign(item.change) === sign)
        .map((item) => item.result);
    list('Better', changed(1), change);
    list('Worse', changed(-1), change);
  }
  return lines.join('\n');
}

function summary(report, where = '') {
  const { questions, found, meanReciprocalRank: mrr } = report;
  const rate = `${found} of ${questions} (${percent(found / questions)})`;
  return `${rate}${where}.${mrr === null ? '' : ` MRR ${mrr.toFixed(2)}`}`;
}

export function percent(share) {
  // 199 of 200 is not 100%.
  return `${share < 1 ? Math.min(Math.round(share * 100), 99) : 100}%`;
}

function place(found, rank) {
  if (rank) return String(rank);
  return found ? 'nothing, as expected' : 'not found';
}

function score(found, rank) {
  return rank ? 1 / rank : Number(found);
}

function rounded(value) {
  return Number(value.toFixed(4));
}
