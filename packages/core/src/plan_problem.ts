const PLAN_ERROR = /^Malformed V5 (query plan|text query)/;

/**
 * Runs the check of a V5 query plan that a caller wrote. When the check refuses
 * the plan, its error also says which field is wrong and what it must be. The
 * plan is read again for that, so all of it is guarded, and any other error is
 * passed on as it is.
 */
export function withPlanReason(plan: unknown, check: () => void): void {
  try {
    check();
  } catch (error) {
    let message: string | undefined;
    try {
      const text = error instanceof Error ? error.message : '';
      const reason = PLAN_ERROR.test(text) ? planProblem(plan) : undefined;
      if (reason !== undefined) message = `${text} ${reason}`;
    } catch {
      // The plan cannot be read again.
    }
    throw message === undefined ? error : new Error(message);
  }
}

/** What is wrong with a plan, in the order of the checks. */
function planProblem(plan: unknown): string | undefined {
  if (!isRecord(plan)) return 'It must be an EQL string or a plan object.';
  if (plan.version !== 1) return 'version must be the number 1.';
  if (plan.source !== 'knowledge-image-v5')
    return 'source must be "knowledge-image-v5".';
  if (plan.kind !== null && typeof plan.kind !== 'string')
    return 'kind must be a string, or null for every kind.';
  if (!Array.isArray(plan.filters))
    return 'filters must be an array, which can be empty.';
  if (plan.search !== null && !isText(plan.search))
    return 'search must be a non-empty string, or null.';
  if (typeof plan.search === 'string' && plan.search.trim().length === 0)
    return 'search must not be blank.';
  if (plan.orderBy !== undefined) {
    const orderBy = plan.orderBy;
    if (!isRecord(orderBy) || typeof orderBy.field !== 'string')
      return 'orderBy must be an object with field and direction.';
    if (orderBy.direction !== 'asc' && orderBy.direction !== 'desc')
      return 'orderBy.direction must be "asc" or "desc".';
  }
  const textQuery = plan.textQuery;
  if (textQuery === undefined) return undefined;
  if (!isRecord(textQuery))
    return 'textQuery must be an object with mode, rank and terms.';
  if (!['all', 'any', 'partial'].includes(textQuery.mode as string))
    return 'textQuery.mode must be "all", "any" or "partial".';
  if (textQuery.rank !== 'id' && textQuery.rank !== 'relevance')
    return 'textQuery.rank must be "id" or "relevance".';
  if (!Array.isArray(textQuery.terms))
    return 'textQuery.terms must be an array.';
  for (let i = 0; i < textQuery.terms.length; i += 1) {
    const term: unknown = textQuery.terms[i];
    if (!isRecord(term))
      return `textQuery.terms[${i}] must be an object with text and phrase.`;
    if (!isText(term.text))
      return `textQuery.terms[${i}].text must be a non-empty string.`;
    if (typeof term.phrase !== 'boolean')
      return `textQuery.terms[${i}].phrase must be true or false.`;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}
