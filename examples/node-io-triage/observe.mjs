// One instance per attempt. Keep it local and discard it after inspection.
// Pass opaque file identities, never file contents, as keys.
export function observe(statBudget) {
  if (!Number.isSafeInteger(statBudget) || statBudget < 1) {
    throw new RangeError('Expected a positive stat budget');
  }
  const seen = new Set();
  let reads = 0;
  let pending = 0;
  let peak = 0;
  let atRetry = 0;
  let watchFailures = 0;

  return {
    watchError(code) {
      if (code === 'EMFILE') watchFailures++;
    },
    async read(key, operation) {
      const result = await operation();
      reads++;
      seen.add(key);
      return result;
    },
    async stat(operation) {
      peak = Math.max(peak, ++pending);
      try {
        return await operation();
      } finally {
        pending--;
      }
    },
    retryStarting() {
      atRetry = Math.max(atRetry, pending);
    },
    report() {
      // Only these fixed questions cross the MCP boundary. Keep the counters
      // local too. Independent signals can warrant more than one lookup.
      const questions = [];
      if (watchFailures > 1) questions.push('EMFILE idle directory watcher');
      if (reads > seen.size)
        questions.push('publication comparison repeated reads');
      if (peak > statBudget) questions.push('peak metadata dispatch budget');
      if (atRetry > 0) questions.push('retry siblings settlement queue');
      return {
        reads,
        distinct: seen.size,
        watchFailures,
        peak,
        pending,
        atRetry,
        questions,
      };
    },
  };
}
