// A deliberately small, fail-closed evaluator for the fictitious demo schema.
// This is not a real vehicle-parts catalog or a production fitment engine.
const requiredText = ['sku', 'make', 'model', 'body', 'side'];
const dayMs = 24 * 60 * 60 * 1000;

function nonempty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function day(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return null;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
    ? time
    : null;
}

function normalize(value) {
  return value.trim().normalize('NFC').toLowerCase();
}

function validRecord(record) {
  return (
    record &&
    typeof record === 'object' &&
    requiredText.every((field) => nonempty(record[field])) &&
    Number.isInteger(record.yearFrom) &&
    Number.isInteger(record.yearTo) &&
    record.yearFrom >= 1886 &&
    record.yearFrom <= record.yearTo &&
    record.yearTo <= 9999 &&
    ['supports', 'excludes'].includes(record.assertion) &&
    nonempty(record.sourceId) &&
    nonempty(record.publisher) &&
    day(record.reviewedOn) !== null
  );
}

/**
 * Evaluate explicit assertions supplied by the caller. No source authority or
 * completeness can be inferred from this function or a Knolo receipt.
 */
export function assessFitment(
  request,
  records,
  { asOf, maxAgeDays = 365 } = {}
) {
  if (
    !request ||
    typeof request !== 'object' ||
    !requiredText.every((field) => nonempty(request[field])) ||
    !Number.isInteger(request.year) ||
    request.year < 1886 ||
    request.year > 9999
  ) {
    return { status: 'unknown', reason: 'incomplete-request', evidence: [] };
  }
  const decisionDay = day(asOf);
  if (decisionDay === null || !Number.isInteger(maxAgeDays) || maxAgeDays < 0) {
    return { status: 'unknown', reason: 'invalid-policy', evidence: [] };
  }
  if (
    !Array.isArray(records) ||
    records.some((record) => !validRecord(record))
  ) {
    return { status: 'unknown', reason: 'malformed-evidence', evidence: [] };
  }

  const matching = records.filter((record) => {
    const age = (decisionDay - day(record.reviewedOn)) / dayMs;
    return (
      record.sku.trim() === request.sku.trim() &&
      ['make', 'model', 'body', 'side'].every(
        (field) => normalize(record[field]) === normalize(request[field])
      ) &&
      request.year >= record.yearFrom &&
      request.year <= record.yearTo &&
      age >= 0 &&
      age <= maxAgeDays
    );
  });
  const positive = matching.some((record) => record.assertion === 'supports');
  const negative = matching.some((record) => record.assertion === 'excludes');
  const status =
    positive && negative
      ? 'conflict'
      : positive
        ? 'supported'
        : negative
          ? 'excluded'
          : 'unknown';
  return {
    status,
    reason:
      status === 'unknown'
        ? 'no-current-matching-assertion'
        : 'explicit-current-assertion',
    evidence: matching.map(
      ({ sourceId, publisher, reviewedOn, assertion }) => ({
        sourceId,
        publisher,
        reviewedOn,
        assertion,
      })
    ),
  };
}
