from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path
import pytest

_DIR = Path(__file__).resolve().parent


def _load_smoke(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.syspath_prepend(str(_DIR))
    fake_mcp = types.ModuleType("mcp")
    fake_mcp.Client = object
    fake_mcp.StdioServerParameters = object
    monkeypatch.setitem(sys.modules, "mcp", fake_mcp)
    spec = importlib.util.spec_from_file_location("dify_smoke_mod", _DIR / "smoke.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_dify_smoke_handles_bad_json_and_traversal_receipt_id(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    smoke = _load_smoke(monkeypatch)
    bad = types.SimpleNamespace(content=[types.SimpleNamespace(text="{not json")])
    assert smoke._text_payload(bad) is None

    cfg = tmp_path / "cfg.json"
    cfg.write_text('{"auditDir": "' + str(tmp_path) + '"}', encoding="utf-8")
    body = {
        "hits": [{"excerpt": "Annual enterprise refunds", "objectId": "obj1", "stateRoot": "sha256-abc"}],
        "receipts": [{"receiptId": "qr_../../evil", "stateRoot": "sha256-abc"}],
    }
    with pytest.raises(SystemExit, match="receiptId"):
        smoke.assert_search(cfg, body)
