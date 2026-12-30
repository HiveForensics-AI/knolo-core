// Extract observations from the mounted chunk, never from a local answer key.
export function rates(content, expectedIndex, exactShare = 0.5) {
  const blocks = [...content.matchAll(/```json\s+([\s\S]*?)```/g)];
  if (blocks.length !== 1) throw new Error('Expected one ledger');
  const { index, exact, paraphrase } = JSON.parse(blocks[0][1]);
  if (index !== expectedIndex) throw new Error('Wrong ledger');
  if (!(Number.isFinite(exactShare) && exactShare >= 0 && exactShare <= 1))
    throw new RangeError('Invalid workload share');
  for (const group of [exact, paraphrase]) {
    if (
      !Number.isSafeInteger(group?.queries) ||
      group.queries <= 0 ||
      !Number.isSafeInteger(group.hits) ||
      group.hits < 0 ||
      group.hits > group.queries
    )
      throw new RangeError('Invalid group counts');
  }
  const exactRate = exact.hits / exact.queries;
  const paraphraseRate = paraphrase.hits / paraphrase.queries;
  return {
    index,
    exact: exactRate,
    paraphrase: paraphraseRate,
    observed:
      (exact.hits + paraphrase.hits) / (exact.queries + paraphrase.queries),
    standardized: exactShare * exactRate + (1 - exactShare) * paraphraseRate,
  };
}
