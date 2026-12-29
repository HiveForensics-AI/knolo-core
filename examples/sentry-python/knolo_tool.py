"""Instrument one pinned Knolo search in the caller's Sentry trace."""

import sentry_sdk
from knolo import (
    InvalidKnowledgeImageError,
    KnowledgeHitV5,
    KnowledgeQueryResultV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)


class PinMismatch(ValueError):
    """The verified image is different from the one the caller selected."""


def search(
    data: bytes, query: str, *, expected_root: str
) -> list[KnowledgeHitV5] | KnowledgeQueryResultV5:
    """Return the original lexical or EQL result, including an empty result."""
    with sentry_sdk.start_span(
        name="execute_tool knolo_search_v5",
        attributes={
            "sentry.op": "gen_ai.execute_tool",
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": "knolo_search_v5",
        },
    ) as tool:
        with sentry_sdk.start_span(name="knolo.mount"):
            try:
                image = mount_knowledge_image_v5(data)
            except InvalidKnowledgeImageError:
                tool.set_attribute("knolo.outcome", "invalid_image")
                raise
            if image.state_root != expected_root:
                tool.set_attribute("knolo.outcome", "pin_mismatch")
                raise PinMismatch("Unexpected Knolo V5 state root")

        with sentry_sdk.start_span(name="knolo.query"):
            try:
                result = query_knowledge_image_v5(image, query)
            except ValueError:
                tool.set_attribute("knolo.outcome", "invalid_query")
                raise
        if isinstance(result, KnowledgeQueryResultV5):
            mode, count = "eql", len(result.hits)
        else:
            mode, count = "lexical", len(result)
        tool.set_attribute("knolo.mode", mode)
        tool.set_attribute("knolo.hits", count)
        tool.set_attribute("knolo.outcome", "hit" if count else "empty")
        return result
