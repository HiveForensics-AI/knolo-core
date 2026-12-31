"""Run real Chatlas and Knolo tools without a model or credentials."""

import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import create_autospec

from chatlas import Chat, Provider
from chatlas.types import Model
from quote_line import _contains, install

HERE = Path(__file__).resolve().parent
GLAMA = HERE.parent / "glama"
POLICY = GLAMA / "policy.json"


def config(folder, image, pins):
    folder.mkdir()
    mount = dict(
        id="manual",
        path=str(image),
        policyPath=str(POLICY),
        principal="mcp:reader",
        agents=["mcp"],
        **pins,
    )
    path = folder / "knolo-mcp.json"
    path.write_text(
        json.dumps(
            {"agentId": "mcp", "auditDir": str(folder / "audit"), "mounts": [mount]}
        ),
        encoding="utf-8",
    )
    return path


def run(chat, root):
    assert not _contains("Cafe\u0301te\u0301ria refunds", "cafe")
    assert not _contains("Re\u0301activation fees", "activation fees")
    assert _contains("Cafe\u0301 or Cafe", "cafe")

    draft = root / "draft.v5"
    pins = subprocess.check_output(["node", HERE / "draft.mjs", POLICY, draft])
    configs = {
        "published": config(
            root / "published",
            GLAMA / "demo.v5",
            json.loads((GLAMA / "pins.json").read_bytes()),
        ),
        "draft": config(root / "draft", draft, json.loads(pins)),
    }
    install(chat, **configs)
    (tool,) = chat.get_tools()
    assert tool.name == "quote_line"
    try:
        install(chat, **configs)
    except ValueError:
        assert chat.get_tools() == [tool]
    else:
        raise AssertionError("Replaced an existing tool")

    def check(edition, subject, detail, match, reason=None, line=None, span=None):
        result = tool.func(edition=edition, subject=subject, detail=detail)
        expected = {"edition": edition, "status": "declined", "reason": reason}
        if line:
            expected = {"edition": edition, "status": "quoted", "line": line}
        assert json.loads(result.get_model_value()) == expected, result.value
        extra = result.extra
        audit = root / edition / "audit" / f"{extra['receiptId']}.json"
        record = json.loads(audit.read_bytes())
        assert record["query"] == f'"{subject}" "{detail}"'
        assert record["match"] == extra["match"] == match
        assert record["receiptId"] == extra["receiptId"]
        assert record["byteSha256"] == extra["byteSha256"]
        assert record["returned"] == ([extra["hit"]] if match != "none" else [])
        if span:
            assert extra["line"] == {"start": span[0], "end": span[1]}
        else:
            assert "line" not in extra
        print(edition, subject, "+", detail, f"({match})", reason or line)

    enterprise = "enterprise refunds"
    check("published", enterprise, "within 14 days", "all", "no_line")
    start = len("# Remboursements – épreuve\r\n\r\n".encode())
    check(
        "draft",
        enterprise,
        "within 14 days",
        "all",
        line="Annual enterprise refunds are available within 14 days.",
        span=(start, start + 55),
    )
    check(
        "published",
        enterprise,
        "within 30 days",
        "all",
        line="Annual enterprise refunds are available within 30 days.",
        span=(11, 66),
    )
    check(
        "published",
        "monthly plans",
        "within 14 days",
        "all",
        line="Monthly plans are available within 14 days.",
        span=(67, 110),
    )
    check("published", enterprise, "within 90 days", "partial", "partial")
    check("published", "available", "days", "all", "multiple_lines")
    check("published", "no match", "cranes", "none", "no_hits")
    check("draft", "archive requests", "14 days", "all", "no_line")
    check("draft", "incomplete note", "terminator", "all", "no_line")

    before = set(root.glob("*/audit/*.json"))
    for args in [("missing", enterprise, "days"), ("draft", enterprise, 'a"b')]:
        assert tool.func(*args).value["status"] == "invalid"
    assert set(root.glob("*/audit/*.json")) == before

    audit = root / "published" / "audit"
    audit.rename(root / "saved")
    audit.touch()
    failed = tool.func("published", enterprise, "within 30 days")
    assert json.loads(failed.get_model_value()) == {
        "edition": "published",
        "status": "error",
    }
    assert failed.extra is None


if __name__ == "__main__":
    provider = create_autospec(Provider, instance=True)
    with (
        TemporaryDirectory(prefix="Knolo editions ") as tmp,
        Chat(provider=provider, model=Model(name="offline")) as chat,
    ):
        run(chat, Path(tmp).resolve())
    provider.chat_perform.assert_not_called()
    provider.chat_perform_async.assert_not_called()
    print("OK: two editions, audit failure handled, zero model calls")
