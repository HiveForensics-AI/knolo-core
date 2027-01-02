from __future__ import annotations

import importlib.util
from pathlib import Path
import pytest

_DIR = Path(__file__).resolve().parent


def _load_smoke(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.syspath_prepend(str(_DIR))
    spec = importlib.util.spec_from_file_location("langflow_smoke_mod", _DIR / "smoke.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_langflow_smoke_handles_bad_json_and_traversal_receipt_id(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    smoke = _load_smoke(monkeypatch)
    assert smoke._text_payload({"content": [{"text": "not-json"}]}) is None
    with pytest.raises(SystemExit, match="missing component"):
        smoke.node_by_id({"data": {"nodes": [None, "bad"]}}, "Agent-knolo")

    cfg = tmp_path / "cfg.json"
    cfg.write_text('{"auditDir": "' + str(tmp_path) + '"}', encoding="utf-8")
    body = {
        "hits": [{"excerpt": "Annual enterprise refunds", "objectId": "obj1", "stateRoot": "sha256-abc"}],
        "receipts": [{"receiptId": "qr_../escape", "stateRoot": "sha256-abc"}],
    }
    with pytest.raises(SystemExit, match="receiptId"):
        smoke.assert_search(cfg, body)
