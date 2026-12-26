"""Convert single-image Knolo rankings into Ragas ID metrics."""

from ragas import SingleTurnSample
from ragas.metrics import IDBasedContextPrecision, IDBasedContextRecall


def _ids(values, label):
    # Ragas compares sets of stringified IDs. Neither duplicates nor a
    # number and its string spelling should silently collapse into one ID.
    if not isinstance(values, list) or any(
        not isinstance(value, str) or not value.strip() for value in values
    ):
        raise ValueError(f"{label} must be a list of nonempty strings")
    if len(set(values)) != len(values):
        raise ValueError(f"duplicate {label}")
    return values


async def score_at(gold, ranking, k):
    """Score at most the first k hits, retaining the search match mode."""
    if type(k) is not int or k < 1:
        raise ValueError("k must be a positive integer")
    limit = ranking["limit"]
    if type(limit) is not int or k > limit:
        raise ValueError("k exceeds the requested search depth")
    for key in ("imageId", "stateRoot"):
        expected = gold[key]
        if not isinstance(expected, str) or not expected or ranking[key] != expected:
            raise ValueError(f"mismatched {key}")
    refs = _ids(gold["reference_context_ids"], "reference IDs")
    if not refs:
        raise ValueError("at least one relevant object is required")
    hits = _ids(ranking["retrieved_context_ids"], "retrieved IDs")
    if len(hits) > limit:
        raise ValueError("too many hits for this search")
    match = ranking["match"]
    valid_mode = match in ("all", "any", "partial", "none")
    if not valid_mode or (match == "none") != (not hits):
        raise ValueError("match mode and retrieved IDs disagree")

    sample = SingleTurnSample(
        retrieved_context_ids=hits[:k],
        reference_context_ids=refs,
    )
    # Precision has no denominator on an empty search. Preserve this as
    # JSON null rather than emitting a non-finite number or a perfect score.
    precision = None
    if hits:
        precision = await IDBasedContextPrecision().single_turn_ascore(sample)
    recall = await IDBasedContextRecall().single_turn_ascore(sample)
    return {"k": k, "match": match, "precision": precision, "recall": recall}
