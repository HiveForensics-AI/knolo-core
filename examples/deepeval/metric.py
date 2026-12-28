"""DeepEval metric for a quoted answer from one search followed by one read."""

from deepeval.metrics import BaseMetric
from deepeval.test_case import LLMTestCase


class PinnedReadMetric(BaseMetric):
    """Bind the observed search, read and verbatim answer to a caller-selected pin."""

    def __init__(self, image_id: str, state_root: str):
        if not image_id or not state_root:
            raise ValueError("An independent image ID and state root are required")
        self.image_id = image_id
        self.state_root = state_root
        self.threshold = 1.0

    @property
    def __name__(self):
        return "Knolo pinned read"

    def _failure(self, case: LLMTestCase) -> str | None:
        names = ["knolo_search", "knolo_get"]
        calls = [c for c in case.mcp_tools_called or [] if c.name in names]
        if [c.name for c in calls] != names:
            return "Expected one search followed by one read"
        search, read = calls
        if search.result.is_error or read.result.is_error:
            return "MCP returned an error"
        if search.args.get("query") != case.input:
            return "Search used another question"
        result = search.result.structured_content
        page = read.result.structured_content
        if not isinstance(result, dict) or not isinstance(page, dict):
            return "Missing structured tool result"

        obj = read.args.get("objectId")
        if not isinstance(obj, str) or not obj:
            return "Missing requested object"
        expected = {
            "imageId": self.image_id,
            "stateRoot": self.state_root,
            "objectId": obj,
        }
        for label, data in [("Read request", read.args), ("Read result", page)]:
            if any(data.get(k) != v for k, v in expected.items()):
                return label + " points outside the expected revision"

        hits = result.get("hits")
        if not isinstance(hits, list) or not any(
            isinstance(h, dict) and all(h.get(k) == v for k, v in expected.items())
            for h in hits
        ):
            return "The search did not return this object at the expected revision"
        if not page.get("content") or case.actual_output != page["content"]:
            return "The answer differs from the retrieved text"
        return None

    def measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        failure = self._failure(test_case)
        self.reason = (
            failure or "The search, read and quotation agree with the expected revision"
        )
        self.score = 0.0 if failure else 1.0
        self.success = self.is_successful()
        return self.score

    async def a_measure(self, test_case: LLMTestCase, *args, **kwargs) -> float:
        return self.measure(test_case)
