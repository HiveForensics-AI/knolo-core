from __future__ import annotations

import importlib.util
import os
import site
import sys
from pathlib import Path
from unittest import mock

SITECUSTOMIZE_PATH = Path(__file__).resolve().parents[1] / "sitecustomize.py"


def _load_sitecustomize():
    spec = importlib.util.spec_from_file_location("knolo_test_sitecustomize", SITECUSTOMIZE_PATH)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_sitecustomize_respects_enable_user_site_false(monkeypatch, tmp_path):
    orig_base = site.USER_BASE
    orig_site = site.USER_SITE
    orig_env = os.environ.get("PYTHONUSERBASE")
    orig_path = list(sys.path)
    try:
        monkeypatch.setattr(site, "ENABLE_USER_SITE", False)
        monkeypatch.setattr(site, "USER_BASE", str(tmp_path / "unchanged-base"))
        monkeypatch.setattr(site, "USER_SITE", str(tmp_path / "unchanged-site"))
        monkeypatch.delenv("PYTHONUSERBASE", raising=False)
        _load_sitecustomize()
        assert site.USER_BASE == str(tmp_path / "unchanged-base")
        assert site.USER_SITE == str(tmp_path / "unchanged-site")
        assert "PYTHONUSERBASE" not in os.environ
    finally:
        site.USER_BASE = orig_base
        site.USER_SITE = orig_site
        if orig_env is None:
            os.environ.pop("PYTHONUSERBASE", None)
        else:
            os.environ["PYTHONUSERBASE"] = orig_env
        sys.path[:] = orig_path


def test_sitecustomize_uses_platform_layout_and_survives_readonly_mkdir(monkeypatch, tmp_path):
    orig_base = site.USER_BASE
    orig_site = site.USER_SITE
    orig_env = os.environ.get("PYTHONUSERBASE")
    orig_path = list(sys.path)
    try:
        monkeypatch.setattr(site, "ENABLE_USER_SITE", False)
        mod = _load_sitecustomize()
        base = tmp_path / ".python-user-base"
        assert mod._user_site_dir(base, is_windows=True, version_info=(3, 12)) == (
            base / "Python312" / "site-packages"
        )
        assert mod._user_site_dir(base, is_windows=False, version_info=(3, 12)) == (
            base / "lib" / "python3.12" / "site-packages"
        )

        # Simulate read-only filesystem raising OSError during mkdir
        monkeypatch.setattr(site, "ENABLE_USER_SITE", True)
        with mock.patch.object(Path, "mkdir", side_effect=PermissionError("read-only")):
            mod._bootstrap_local_user_site()
    finally:
        site.USER_BASE = orig_base
        site.USER_SITE = orig_site
        if orig_env is None:
            os.environ.pop("PYTHONUSERBASE", None)
        else:
            os.environ["PYTHONUSERBASE"] = orig_env
        sys.path[:] = orig_path
