from __future__ import annotations

import importlib.util
from pathlib import Path

BUILD_META_PATH = Path(__file__).resolve().parents[1] / "setuptools" / "build_meta.py"


def _load_backend():
    spec = importlib.util.spec_from_file_location("knolo_build_meta_test", BUILD_META_PATH)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_iter_sdist_paths_is_sorted_and_excludes_symlinks() -> None:
    backend = _load_backend()
    paths = list(backend._iter_sdist_paths())
    rel_names = [p.relative_to(backend.ROOT).as_posix() for p in paths]
    assert rel_names == sorted(rel_names)
    assert all(not p.is_symlink() and p.is_file() for p in paths)
