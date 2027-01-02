from __future__ import annotations

import base64
import csv
import hashlib
import importlib.util
import io
import os
import subprocess
import sys
import tarfile
import time
import zipfile
from pathlib import Path

import pytest

BUILD_BACKEND_PATH = Path(__file__).resolve().parents[1] / "setuptools" / "build_meta.py"


def _load_backend():
    spec = importlib.util.spec_from_file_location("knolo_build_meta_safety_test", BUILD_BACKEND_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _try_symlink(link_path: Path, target_path: Path, *, target_is_directory: bool = False) -> bool:
    try:
        os.symlink(target_path, link_path, target_is_directory=target_is_directory)
        return True
    except (OSError, NotImplementedError):
        return False


def test_sdist_is_byte_deterministic_and_uses_posix_headers(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    backend = _load_backend()
    monkeypatch.delenv("SOURCE_DATE_EPOCH", raising=False)

    out1 = tmp_path / "run1"
    out2 = tmp_path / "run2"
    name1 = backend.build_sdist(out1)
    time.sleep(1.05)
    name2 = backend.build_sdist(out2)

    assert name1 == name2 == backend.SDIST_NAME
    bytes1 = (out1 / name1).read_bytes()
    bytes2 = (out2 / name2).read_bytes()
    assert bytes1 == bytes2

    with tarfile.open(out1 / name1, "r:gz") as tf:
        members = tf.getmembers()
        names = [m.name for m in members]
        assert names[-1] == f"knolo-{backend.VERSION}/PKG-INFO"
        source_names = names[:-1]
        assert source_names == sorted(source_names)
        assert all("\\" not in n for n in names)
        assert all(m.uid == 0 and m.gid == 0 and m.uname == "" and m.gname == "" for m in members)
        assert all(m.mtime == 0 for m in members)
        assert all(m.isreg() for m in members)
        assert f"knolo-{backend.VERSION}/pyproject.toml" in source_names
        assert f"knolo-{backend.VERSION}/src/knolo/__init__.py" in source_names


def test_sdist_and_wheel_handle_large_and_invalid_source_date_epoch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    backend = _load_backend()
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "1700000000")
    out = tmp_path / "epoch"
    name = backend.build_sdist(out)
    with tarfile.open(out / name, "r:gz") as tf:
        assert all(m.mtime == 1700000000 for m in tf.getmembers())

    # Epoch > 0xFFFFFFFF (32-bit gzip limit) must clamp gzip mtime without raising struct.error
    monkeypatch.setenv("SOURCE_DATE_EPOCH", "5000000000")
    out_large = tmp_path / "epoch_large"
    large_sdist = backend.build_sdist(out_large)
    with tarfile.open(out_large / large_sdist, "r:gz") as tf:
        assert all(m.mtime == 5000000000 for m in tf.getmembers())
    large_whl = backend.build_wheel(out_large)
    with zipfile.ZipFile(out_large / large_whl, "r") as zf:
        assert all(info.date_time[0] == 2107 for info in zf.infolist())

    for bad in ("-1", "abc", "12.5", " 100 "):
        monkeypatch.setenv("SOURCE_DATE_EPOCH", bad)
        with pytest.raises(ValueError, match="SOURCE_DATE_EPOCH"):
            backend.build_sdist(tmp_path / "bad_epoch")


def test_iter_sdist_paths_ignores_skip_names_in_ancestor_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    backend = _load_backend()
    fake_root = tmp_path / "env" / "dist" / "core-python"
    (fake_root / "src" / "knolo").mkdir(parents=True)
    (fake_root / "src" / "knolo" / "__init__.py").write_text("__version__ = '5.6.0'\n", encoding="utf-8")
    (fake_root / "pyproject.toml").write_text('[project]\nversion = "5.6.0"\n', encoding="utf-8")
    (fake_root / "README.md").write_text("# knolo\n", encoding="utf-8")
    (fake_root / "dist").mkdir()
    (fake_root / "dist" / "ignored.whl").write_text("x", encoding="utf-8")
    (fake_root / "build").mkdir()
    (fake_root / "build" / "ignored.txt").write_text("x", encoding="utf-8")
    (fake_root / "knolo.egg-info").mkdir()
    (fake_root / "knolo.egg-info" / "PKG-INFO").write_text("x", encoding="utf-8")
    (fake_root / "src" / "knolo" / "stale.pyc").write_bytes(b"pyc")
    (fake_root / ".DS_Store").write_bytes(b"ds")

    monkeypatch.setattr(backend, "ROOT", fake_root)
    rel_names = [p.relative_to(fake_root).as_posix() for p in backend._iter_sdist_paths()]
    assert rel_names == ["README.md", "pyproject.toml", "src/knolo/__init__.py"]


def test_project_version_handles_inline_comments_and_rejects_traversal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    backend = _load_backend()
    fake_root = tmp_path / "pkg"
    fake_root.mkdir()
    (fake_root / "pyproject.toml").write_text(
        '[project] # metadata\nname = "knolo"\nversion = "5.6.0" # inline comment\n',
        encoding="utf-8",
    )
    monkeypatch.setattr(backend, "ROOT", fake_root)
    assert backend._project_version() == "5.6.0"
    assert (
        backend._parse_project_version_fallback(
            '[project] # comment\nversion = "5.6.0" # trailing\n'
        )
        == "5.6.0"
    )

    for bad_ver in ("../evil", "1.0/2.0", "1.0\\2.0", "1.0\n2.0", ""):
        (fake_root / "pyproject.toml").write_text(
            f'[project]\nversion = {bad_ver!r}\n',
            encoding="utf-8",
        )
        with pytest.raises(RuntimeError):
            backend._project_version()


def test_wheel_is_deterministic_and_record_digests_verify(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    backend = _load_backend()
    monkeypatch.delenv("SOURCE_DATE_EPOCH", raising=False)

    w1_dir = tmp_path / "w1"
    w2_dir = tmp_path / "w2"
    w1_name = backend.build_wheel(w1_dir)
    time.sleep(1.05)
    w2_name = backend.build_wheel(w2_dir)

    assert w1_name == w2_name == backend.WHEEL_NAME
    w1_bytes = (w1_dir / w1_name).read_bytes()
    w2_bytes = (w2_dir / w2_name).read_bytes()
    assert w1_bytes == w2_bytes

    with zipfile.ZipFile(w1_dir / w1_name, "r") as zf:
        infos = zf.infolist()
        assert all(info.date_time == (1980, 1, 1, 0, 0, 0) for info in infos)
        record_path = f"{backend.DIST_INFO}/RECORD"
        record_text = zf.read(record_path).decode("utf-8")
        rows = list(csv.reader(io.StringIO(record_text)))
        assert len(rows) == len(infos)
        for arcname, digest_col, size_col in rows:
            if arcname == record_path:
                assert digest_col == "" and size_col == ""
                continue
            payload = zf.read(arcname)
            expected_digest = (
                "sha256="
                + base64.urlsafe_b64encode(hashlib.sha256(payload).digest())
                .rstrip(b"=")
                .decode("ascii")
            )
            assert digest_col == expected_digest
            assert size_col == str(len(payload))


def test_metadata_and_editable_build_work_and_validate_paths(tmp_path: Path) -> None:
    backend = _load_backend()
    meta_dir = tmp_path / "meta"
    dist_info_name = backend.prepare_metadata_for_build_wheel(str(meta_dir))
    assert dist_info_name == backend.DIST_INFO
    assert (meta_dir / dist_info_name / "METADATA").is_file()
    assert (meta_dir / dist_info_name / "WHEEL").is_file()
    assert (meta_dir / dist_info_name / "top_level.txt").read_text(encoding="utf-8") == "knolo\n"

    edit_dir = tmp_path / "editable"
    edit_whl = backend.build_editable(str(edit_dir), metadata_directory=str(meta_dir))
    with zipfile.ZipFile(edit_dir / edit_whl, "r") as zf:
        pth = zf.read("knolo.pth").decode("utf-8")
        assert pth.endswith("\n")
        assert Path(pth.strip()).resolve() == (backend.ROOT / "src").resolve()

    with pytest.raises(ValueError):
        backend.build_wheel(str(tmp_path / "bad\x00dir"))
    file_blocker = tmp_path / "not_a_dir"
    file_blocker.write_text("x", encoding="utf-8")
    with pytest.raises(RuntimeError):
        backend.build_sdist(file_blocker)

    out_with_dir = tmp_path / "dir_collision"
    (out_with_dir / backend.WHEEL_NAME).mkdir(parents=True)
    with pytest.raises(RuntimeError, match="directory"):
        backend.build_wheel(out_with_dir)


def test_symlinks_are_excluded_from_sdist_and_refused_as_sources_or_targets(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    backend = _load_backend()
    outside = tmp_path / "outside.txt"
    outside.write_text("secret-outside-data", encoding="utf-8")
    outside_dir = tmp_path / "outside_dir"
    outside_dir.mkdir()
    (outside_dir / "leak.py").write_text("SECRET = 1\n", encoding="utf-8")

    fake_root = tmp_path / "pkg_sym"
    (fake_root / "src" / "knolo").mkdir(parents=True)
    (fake_root / "src" / "knolo" / "__init__.py").write_text("__version__ = '5.6.0'\n", encoding="utf-8")
    (fake_root / "pyproject.toml").write_text('[project]\nversion = "5.6.0"\n', encoding="utf-8")
    (fake_root / "README.md").write_text("# knolo\n", encoding="utf-8")

    file_link = fake_root / "src" / "knolo" / "linked.py"
    dir_link = fake_root / "linked_dir"
    if not _try_symlink(file_link, outside) or not _try_symlink(dir_link, outside_dir, target_is_directory=True):
        pytest.skip("symbolic links are not permitted in this environment")

    monkeypatch.setattr(backend, "ROOT", fake_root)
    rel_names = [p.relative_to(fake_root).as_posix() for p in backend._iter_sdist_paths()]
    assert "src/knolo/linked.py" not in rel_names
    assert not any(name.startswith("linked_dir/") for name in rel_names)

    monkeypatch.setattr(backend, "_wheel_files", lambda: [Path("src/knolo/linked.py")])
    with pytest.raises(RuntimeError, match="regular file"):
        backend.build_wheel(tmp_path / "wheel_out")

    sym_out_dir = tmp_path / "sym_target_dir"
    sym_out_dir.mkdir()
    victim = tmp_path / "victim.whl"
    victim.write_bytes(b"original")
    assert _try_symlink(sym_out_dir / backend.WHEEL_NAME, victim)
    monkeypatch.setattr(backend, "_wheel_files", lambda: [Path("src/knolo/__init__.py")])
    with pytest.raises(RuntimeError, match="symbolic link"):
        backend.build_wheel(sym_out_dir)
    assert victim.read_bytes() == b"original"

    real_dir = tmp_path / "real_out"
    real_dir.mkdir()
    dir_symlink_out = tmp_path / "out_link"
    assert _try_symlink(dir_symlink_out, real_dir, target_is_directory=True)
    with pytest.raises(RuntimeError, match="symbolic link"):
        backend.build_sdist(dir_symlink_out)


@pytest.mark.skipif(sys.platform != "win32", reason="Windows NTFS junction test")
def test_windows_ntfs_junctions_are_refused(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    backend = _load_backend()
    real_target = tmp_path / "real_target"
    real_target.mkdir()
    junc_dir = tmp_path / "junc_dir"
    r = subprocess.run(
        ["cmd", "/c", "mklink", "/J", str(junc_dir), str(real_target)],
        capture_output=True,
        text=True,
    )
    if r.returncode != 0:
        pytest.skip("NTFS junction creation unavailable")

    fake_root = tmp_path / "pkg_junc"
    src_junc = fake_root / "junc_src"
    try:
        with pytest.raises(RuntimeError, match="junction"):
            backend.build_wheel(junc_dir)
        with pytest.raises(RuntimeError, match="junction"):
            backend.build_wheel(junc_dir / "nested_sub")
        with pytest.raises(RuntimeError, match="junction"):
            backend.build_sdist(junc_dir)
        assert list(real_target.iterdir()) == []

        (fake_root / "src" / "knolo").mkdir(parents=True)
        (fake_root / "src" / "knolo" / "__init__.py").write_text("__version__ = '5.6.0'\n", encoding="utf-8")
        (real_target / "secret.py").write_text("SECRET = 1\n", encoding="utf-8")
        r2 = subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(src_junc), str(real_target)],
            capture_output=True,
            text=True,
        )
        assert r2.returncode == 0
        monkeypatch.setattr(backend, "ROOT", fake_root)
        rel_names = [p.relative_to(fake_root).as_posix() for p in backend._iter_sdist_paths()]
        assert not any(name.startswith("junc_src/") for name in rel_names)
    finally:
        for p in (src_junc, junc_dir):
            if p.exists() or os.path.islink(p):
                try:
                    os.rmdir(p)
                except OSError:
                    pass
