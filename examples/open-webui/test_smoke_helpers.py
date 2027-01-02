from __future__ import annotations

import importlib.util
from pathlib import Path
import pytest

_DIR = Path(__file__).resolve().parent


def _load_smoke(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.syspath_prepend(str(_DIR))
    spec = importlib.util.spec_from_file_location("open_webui_smoke_mod", _DIR / "smoke.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_open_webui_smoke_rejects_non_http_schemes(monkeypatch: pytest.MonkeyPatch) -> None:
    smoke = _load_smoke(monkeypatch)
    with pytest.raises(ValueError, match="Unsupported URL"):
        smoke.request("file:///etc/passwd", None)
    with pytest.raises(ValueError, match="Unsupported URL"):
        smoke.request("ftp://127.0.0.1/openapi.json", None)
