"""Compare two retrieval policies using a disposable, public two-note fixture."""

import asyncio
import json
import subprocess
import tempfile
from copy import deepcopy
from pathlib import Path

from inspect_ai import eval as evaluate
from inspect_ai.model import ChatMessageTool
from inspect_ai.scorer import CORRECT, INCORRECT
from inspect_ai.tool import ToolDef, ToolError, mcp_connection

from knolo_eval import ABSTAIN, HERE, replay, search_tools, support_policy


def run_policy(config: str, log_dir: Path, require_all: bool):
    (log,) = evaluate(
        support_policy(config, require_all=require_all),
        model="mockllm/model",
        log_dir=str(log_dir),
        display="none",
        max_samples=2,
    )
    if log.status != "success":
        raise RuntimeError(log.error)
    assert not log.stats.model_usage
    assert log.results.scores[0].metrics["accuracy"].value == (
        1.0 if require_all else 0.75
    )
    samples = {sample.id: sample for sample in log.samples}
    expected = {"annual": "all", "monthly": "all", "partial": "partial", "miss": "none"}
    assert samples.keys() == expected.keys()
    ids = set()
    for name, match in expected.items():
        assert not any(event.event == "model" for event in samples[name].events)
        score = samples[name].scores["evidence"]
        proof = score.metadata
        assert proof["integrity"] == "record-and-replay"
        assert proof["match"] == match
        assert bool(proof["object_id"]) == (match != "none")
        ids.add(proof["receipt_id"])
        wrong = name == "partial" and not require_all
        assert score.value == (INCORRECT if wrong else CORRECT)
    assert len(ids) == 4
    partial = samples["partial"]
    if require_all:
        assert partial.output.completion == ABSTAIN
    else:
        assert partial.output.completion == samples["annual"].target
    return samples


def expect_rejection(config: str, query: str, result: dict):
    try:
        replay(config, query, result)
    except ValueError:
        return
    raise AssertionError("Scorer accepted mismatched evidence")


async def check_audit_failure(config: Path):
    settings = json.loads(config.read_text(encoding="utf-8"))
    # A regular file as the parent of the audit directory works on Windows too.
    settings["auditDir"] = str(config / "audit")
    blocked = config.with_name("no audit.json")
    blocked.write_text(json.dumps(settings), encoding="utf-8")
    source = search_tools(str(blocked))
    async with mcp_connection(source):
        (search,) = await source.tools()
        assert ToolDef(search).name == "knolo_search"
        try:
            await search(query="enterprise refunds", limit=1)
        except ToolError as error:
            assert "AUDIT_UNAVAILABLE" in str(error)
        else:
            raise AssertionError("An unavailable audit must not return a hit or miss")


def main():
    with tempfile.TemporaryDirectory(prefix="inspect knolo ") as tmp:
        fixture = HERE.parent / "google_adk_python" / "prepare-fixture.mjs"
        config = subprocess.check_output(
            ["node", str(fixture), tmp], text=True, timeout=30
        ).strip()
        logs = Path(tmp) / "logs"
        run_policy(config, logs, require_all=False)
        print("First hit: 3/4. A refund excerpt was returned for shipping.")
        samples = run_policy(config, logs, require_all=True)
        print("Require all terms: 4/4. All eight observations replayed.")

        def observation(name: str) -> dict:
            message = samples[name].messages[-1]
            assert isinstance(message, ChatMessageTool)
            return json.loads(message.text)

        result = observation("annual")
        replay(config, "enterprise refunds", result)
        expect_rejection(config, "monthly plans", result)
        altered = deepcopy(result)
        altered["hits"][0]["excerpt"] = "Refunds are available for 90 days."
        expect_rejection(config, "enterprise refunds", altered)
        miss = observation("miss")
        miss["receipts"].clear()
        expect_rejection(config, "weekend shipping", miss)

        other = json.loads(Path(config).read_text(encoding="utf-8"))
        other["mounts"][0]["sha256"] = "0" * 64
        unpinned = Path(tmp) / "wrong pin.json"
        unpinned.write_text(json.dumps(other), encoding="utf-8")
        expect_rejection(str(unpinned), "enterprise refunds", result)
        asyncio.run(check_audit_failure(Path(config)))
        print(
            "Wrong query, changed excerpt, missing receipt, wrong pin and blocked audit rejected."
        )


if __name__ == "__main__":
    main()
