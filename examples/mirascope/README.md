# Quote a local Knolo image with Mirascope

A refund assistant finds both 30 days and 14 days in a single chunk. How
can the host check which sentence was actually there? This example uses
[Mirascope tools](https://mirascope.com/docs/learn/llm/tools) to search,
then replay the search and locate an exact quote in the original bytes.
It uses the [Python V5 reader](../../packages/core-python/README.md) and
the small [public demo](../glama/README.md) already in this repository.

## Offline smoke test

From the repository root in a fresh Python 3.13 virtual environment:

```bash
python -m pip install ./packages/core-python mirascope==2.8.2
python examples/mirascope/smoke.py
```

Only installation needs the package index. Five tests cover real
`llm.Toolkit.execute` dispatch, interleaved queries, false quotes, pin
mismatches, the lexical query boundary and UTF-8 offsets. No model,
provider key, server, Node.js build or new pack is needed.

## Wire the tools into a host

Run this from `examples/mirascope` after installation:

```python
import json
from pathlib import Path
from mirascope import llm
from evidence import evidence_tools

demo = Path("../glama")
pins = json.loads((demo / "pins.json").read_text(encoding="utf-8"))
tools = evidence_tools(
    (demo / "demo.v5").read_bytes(),
    digest=pins["sha256"],
    state_root=pins["stateRoot"],
)
kit = llm.Toolkit(tools)

def invoke(name, **args):
    output = kit.execute(llm.ToolCall(id=name, name=name, args=json.dumps(args)))
    if output.error:
        raise output.error
    return output.result

hit = invoke("knolo_search", query="refunds")["hits"][0]
print(invoke("knolo_quote", query="refunds", object_id=hit["object_id"],
             quote="Monthly plans are available within 14 days."))
```

Use the same `tools` list as the `tools=` argument of a Mirascope
`@llm.call`. Display a citation from the tool output only when `found` is
true. The interval `[start_byte, end_byte)` addresses the first occurrence
in the object's UTF-8 payload. The object ID and state root identify the
source. Changing 14 to 30 in that sentence returns `{"found": false}`.

The host supplies trusted pins independently of any untrusted image.
Only public UTF-8 chunks belong here. This direct reader has no per-caller
policy or portable audit receipt. A connected model can see excerpts.
Keep the tool output separate from instructions. Both tools use the same
snapshot and restrict lexical results to three chunks and the first 600
characters of each. A miss can mean the quote was outside that window.
Replay checks membership for the supplied query, without tracking prior
calls. An exact quote alone cannot establish that a policy applies.
