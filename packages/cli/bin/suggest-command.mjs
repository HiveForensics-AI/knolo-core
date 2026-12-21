export const USAGE_EXIT_CODE = 2;

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

export function suggestCommand(word, candidates) {
  const maxDistance = word.length <= 4 ? 1 : 2;
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    if (Math.abs(candidate.length - word.length) > maxDistance) continue;
    const distance = editDistance(word.toLowerCase(), candidate);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return bestDistance <= maxDistance ? best : null;
}

export function subcommandError(group, word, candidates, message, usage = '') {
  const suggestion = suggestCommand(word, candidates);
  const hint = suggestion
    ? ` Did you mean "knolo ${group} ${suggestion}"?`
    : '';
  const error = new Error(message + hint + (usage ? '\n' + usage : ''));
  error.exitCode = USAGE_EXIT_CODE;
  return error;
}
