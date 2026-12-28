const CONTRACT_FIELDS = ['revision', 'split', 'metric', 'evaluator'];

function indexExamples(examples) {
  const indexed = new Map();
  for (const example of examples) {
    if (indexed.has(example.id)) return { duplicate: example.id };
    indexed.set(example.id, example);
  }
  return { indexed };
}

function score(examples) {
  let correct = 0;
  for (const { label, prediction } of examples) {
    correct += Number(label === prediction);
  }
  return { correct, total: examples.length };
}

export function compareRuns(baseline, candidate) {
  for (const field of CONTRACT_FIELDS) {
    const expected = baseline[field];
    if (
      typeof expected !== 'string' ||
      !expected.trim() ||
      expected !== candidate[field]
    ) {
      return { decision: 'withheld', reason: 'incompatible contract', field };
    }
  }
  if (baseline.metric !== 'exact-match') {
    return { decision: 'withheld', reason: 'unsupported metric' };
  }
  const left = indexExamples(baseline.examples);
  const right = indexExamples(candidate.examples);
  if ('duplicate' in left) {
    return {
      decision: 'withheld',
      reason: 'duplicate baseline ID',
      id: left.duplicate,
    };
  }
  if ('duplicate' in right) {
    return {
      decision: 'withheld',
      reason: 'duplicate candidate ID',
      id: right.duplicate,
    };
  }
  if (!left.indexed.size || !right.indexed.size) {
    return { decision: 'withheld', reason: 'empty evaluation' };
  }

  const scores = {
    baseline: score(baseline.examples),
    candidate: score(candidate.examples),
  };
  const missing = [...left.indexed.keys()]
    .filter((id) => !right.indexed.has(id))
    .sort();
  const extra = [...right.indexed.keys()]
    .filter((id) => !left.indexed.has(id))
    .sort();
  if (missing.length || extra.length) {
    return {
      decision: 'withheld',
      reason: 'different sample',
      missing,
      extra,
      scores,
    };
  }

  const paired = { both: 0, candidateOnly: 0, baselineOnly: 0, neither: 0 };
  for (const [id, row] of left.indexed) {
    const candidateRow = right.indexed.get(id);
    if (row.label !== candidateRow.label) {
      return { decision: 'withheld', reason: 'label mismatch', id };
    }
    const baselineCorrect = row.label === row.prediction;
    const candidateCorrect = candidateRow.label === candidateRow.prediction;
    if (baselineCorrect && candidateCorrect) paired.both += 1;
    else if (candidateCorrect) paired.candidateOnly += 1;
    else if (baselineCorrect) paired.baselineOnly += 1;
    else paired.neither += 1;
  }
  return { decision: 'paired', scores, paired };
}
