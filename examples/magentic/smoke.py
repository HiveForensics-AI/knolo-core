"""Execute a Magentic tool turn locally. No model, network or account required."""

import asyncio
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from knolo_chat import KnoloChat, local_client
from magentic import (
    AssistantMessage,
    AsyncParallelFunctionCall,
    FunctionCall,
    FunctionResultMessage,
)
from magentic.chat_model.base import ChatModel
from mcp import Client

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
QUERIES = [
    (
        "enterprise refunds",
        "all",
        "Annual enterprise refunds are available within 30 days.",
    ),
    ("monthly plans", "all", "Monthly plans are available within 14 days."),
    ("enterprise monthly", "partial", None),
    ("annual OR monthly", "any", None),
    ("lifetime warranty", "none", None),
    ("available", "all", None),
    ("monthly plans", "all", "Monthly plans are available within 14 days."),
]


class ScriptedModel(ChatModel):
    """Use only the function registered with Magentic, without a provider."""

    def complete(self, *args, **kwargs):
        raise AssertionError("Expected an asynchronous chat")

    async def acomplete(self, messages, functions, output_types, *, stop=None):
        (lookup,) = functions
        assert lookup.__name__ == "lookup"
        assert AsyncParallelFunctionCall in output_types
        self.calls = [FunctionCall(lookup, query) for query, _, _ in QUERIES]

        async def planned_calls():
            for call in self.calls:
                yield call

        return AssistantMessage(AsyncParallelFunctionCall(planned_calls()))


async def run_turn(client: Client, mount: dict, audit: Path) -> list[str]:
    host = KnoloChat(client, image_id=mount["id"], state_root=mount["stateRoot"])
    model = ScriptedModel()
    with model:
        chat = host.start("Compare the annual refund window with the monthly one.")
        turn = await chat.asubmit()
        completed = await turn.aexec_function_call()
    calls = model.calls
    messages = completed.messages[len(turn.messages) :]
    receipt_ids = []
    for message, call, (query, match, excerpt) in zip(
        messages, calls, QUERIES, strict=True
    ):
        assert isinstance(message, FunctionResultMessage)
        assert message.function_call is call
        body = message.content
        assert body["match"] == match
        assert body["stateRoot"] == mount["stateRoot"]
        assert body["imageId"] == mount["id"]
        receipt_id = body["receiptId"]
        assert re.fullmatch(r"qr_[0-9a-f]{24}", receipt_id)
        receipt = json.loads((audit / f"{receipt_id}.json").read_text(encoding="utf-8"))
        assert receipt["query"] == query
        assert receipt["receiptId"] == receipt_id
        assert receipt["stateRoot"] == body["stateRoot"]
        if excerpt is None:
            assert "excerpt" not in body
            assert body["status"] == (
                "ambiguous" if match == "all" else "no_all_term_match"
            )
        else:
            assert body["status"] == "excerpt" and body["excerpt"] == excerpt
            assert receipt["returned"] == [
                {key: body[key] for key in ("objectId", "start", "end")}
            ]
        receipt_ids.append(receipt_id)
    assert len(set(receipt_ids)) == len(calls)
    print(
        f"{len(calls)} parallel calls, 3 excerpts, 4 abstentions, all receipts paired."
    )
    return receipt_ids


async def exercise(config: Path) -> list[str]:
    settings = json.loads(config.read_text(encoding="utf-8"))
    mount = settings["mounts"][0]
    async with local_client(config) as client:
        ids = await run_turn(client, mount, Path(settings["auditDir"]))
        stale = KnoloChat(client, image_id=mount["id"], state_root="sha256-" + "0" * 64)
        try:
            await stale.lookup("monthly plans")
        except RuntimeError as error:
            assert "different mount or revision" in str(error)
        else:
            raise AssertionError("A different revision was accepted")
    print("Rejected a mismatched state root.")
    candidate = config.with_name("unsupported.json")
    for field, value in (("maxHits", 1), ("autoRebuild", {})):
        candidate.write_text(json.dumps({**settings, field: value}), encoding="utf-8")
        try:
            local_client(candidate)
        except ValueError as error:
            assert field in str(error)
        else:
            raise AssertionError(f"Unsupported {field} accepted")
    return ids


def main() -> None:
    if not __debug__:
        raise SystemExit("Run this smoke with Python assertions enabled")
    with TemporaryDirectory(prefix="knolo magentic ") as tmp:
        fixture = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
        config = Path(
            subprocess.check_output(["node", fixture, tmp], encoding="utf-8").strip()
        )
        ids = asyncio.run(exercise(config))
        subprocess.run(["node", HERE / "replay.mjs", config, *ids], check=True)


if __name__ == "__main__":
    main()
