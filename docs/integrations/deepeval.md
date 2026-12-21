# DeepEval

Use [the local example](../../examples/deepeval/README.md) to check whether
an agent quoted a passage it actually read from the intended manual release.
A cache keyed only by object ID can reuse the same text after a release
changes. The state root distinguishes the two revisions.

The [custom metric](https://deepeval.com/docs/metrics-custom) consumes a
[DeepEval MCP trace](https://deepeval.com/docs/evaluation-mcp) and runs
without a model. It targets a single-turn, verbatim retrieval task.

## Record a case

1. Read the expected image ID and state root from the deployment's pinned
   configuration, independently of the recorded response.
2. Capture the actual Python MCP client calls in order. Keep each request
   dictionary and the original SDK `CallToolResult`. For each call, build
   `MCPToolCall(name=name, args=args, result=result)`.
3. Pass the exact retrieval query as `input` and the agent's quotation as
   `actual_output`. With `examples/deepeval` on the Python path, a host can
   score its captured turn directly.

```python
from deepeval.test_case import LLMTestCase
from metric import PinnedReadMetric


def score_turn(pin, query, quotation, calls):
    case = LLMTestCase(input=query, actual_output=quotation, mcp_tools_called=calls)
    metric = PinnedReadMetric(pin["id"], pin["stateRoot"])
    return metric.measure(case), metric.reason
```

## Interpret the score

A score of 1 requires one successful `knolo_search` followed by one successful
`knolo_get`. The image ID, object ID and state root in the read request and
response must match a returned hit at the expected revision. The quotation
must equal the returned content. Extra search or read calls make the trace
ambiguous and score 0. Other tools are ignored. Split multi-turn traces before
scoring. Summaries and paraphrases need a different evaluation.

The metric assumes a trusted capture of one server's calls. It checks trace
consistency. The [smoke](../../examples/deepeval/smoke.py) separately
[exports and verifies the search receipts](../guides/receipt-bundle.md) after
each server stops, including the search whose later read is deliberately
swapped in a negative control. Receipt replay checks query integrity and
authorization. It cannot establish which passage the host eventually read
or whether the quoted claim is true. Keep private queries local even when
the caller is redacted.
