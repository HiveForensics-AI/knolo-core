"""The wheel lists its modules by hand, so a new one is easy to leave out."""

import importlib.util
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_wheel_contains_every_module(tmp_path):
    spec = importlib.util.spec_from_file_location("knolo_build_meta", ROOT / "setuptools" / "build_meta.py")
    build_meta = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build_meta)
    with zipfile.ZipFile(tmp_path / build_meta.build_wheel(tmp_path)) as wheel:
        packaged = {name for name in wheel.namelist() if name.endswith(".py")}
    assert packaged == {path.relative_to(ROOT / "src").as_posix() for path in (ROOT / "src").rglob("*.py")}
