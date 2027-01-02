from __future__ import annotations

import base64
import csv
import gzip
import hashlib
import io
import os
import re
import secrets
import stat
import sys
import tarfile
import textwrap
import time
import zipfile
from pathlib import Path
from typing import Iterable

try:
    import tomllib  # type: ignore[import-not-found]
except ModuleNotFoundError:  # Python 3.10 fallback
    tomllib = None

ROOT = Path(__file__).resolve().parents[1]
PACKAGE_NAME = "knolo"

_VERSION_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+-]*$")
_ZIP_MIN_EPOCH = 315532800  # 1980-01-01T00:00:00Z
_MAX_EPOCH = 253402300799  # 9999-12-31T23:59:59Z
_GZIP_MAX_MTIME = 0xFFFFFFFF  # RFC 1952 32-bit unsigned MTIME
_ZIP_MAX_EPOCH = 4354819199  # 2107-12-31T23:59:59Z
_WIN_REPARSE_ATTR = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)

_SDIST_SKIP_DIRS = frozenset(
    {
        ".git",
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        ".python-user-base",
        ".ruff_cache",
        ".tox",
        ".venv",
        "venv",
        "env",
        "dist",
        "build",
    }
)
_SDIST_SKIP_SUFFIXES = (".pyc", ".pyo")
_SDIST_SKIP_NAMES = frozenset({".DS_Store"})


def _is_allowed_darwin_system_symlink(candidate: Path) -> bool:
    if sys.platform != "darwin":
        return False
    text = str(candidate)
    if text not in ("/var", "/tmp", "/etc"):
        return False
    try:
        return os.path.realpath(text) == f"/private{text}"
    except OSError:
        return False


def _is_link_or_reparse(candidate: Path, st: os.stat_result) -> bool:
    if stat.S_ISLNK(st.st_mode):
        return True
    if hasattr(os.path, "isjunction"):
        try:
            if os.path.isjunction(candidate):
                return True
        except OSError:
            return True
    if sys.platform == "win32":
        if bool(getattr(st, "st_file_attributes", 0) & _WIN_REPARSE_ATTR):
            return True
    return False


def _validate_path_arg(value: str | os.PathLike[str], label: str) -> Path:
    if not isinstance(value, (str, os.PathLike)):
        raise TypeError(f"{label} must be a path string or os.PathLike")
    raw = os.fspath(value)
    if not isinstance(raw, str):
        raise TypeError(f"{label} must be a str path, not bytes")
    if not raw or not raw.strip() or "\x00" in raw:
        raise ValueError(f"{label} must be a non-empty path without NUL bytes")
    return Path(raw)


def _assert_safe_ancestors(resolved_path: Path) -> None:
    parent = resolved_path.parent
    parts = parent.parts
    if not parts:
        return
    cursor = Path(parts[0])
    for part in parts[1:]:
        cursor = cursor / part
        try:
            st = os.lstat(cursor)
        except FileNotFoundError:
            break
        if _is_link_or_reparse(cursor, st):
            if _is_allowed_darwin_system_symlink(cursor):
                continue
            raise RuntimeError(f"refusing to traverse symbolic link or junction ancestor: {cursor}")
        if not stat.S_ISDIR(st.st_mode):
            raise RuntimeError(f"refusing to traverse non-directory ancestor: {cursor}")


def _assert_safe_output_dir(value: str | os.PathLike[str], label: str) -> Path:
    raw_path = _validate_path_arg(value, label)
    abs_path = Path(os.path.abspath(str(raw_path)))
    _assert_safe_ancestors(abs_path)
    try:
        st = os.lstat(abs_path)
    except FileNotFoundError:
        abs_path.mkdir(parents=True, exist_ok=True)
        _assert_safe_ancestors(abs_path)
        st = os.lstat(abs_path)
    if _is_link_or_reparse(abs_path, st):
        raise RuntimeError(f"refusing to write into symbolic link or junction directory: {abs_path}")
    if not stat.S_ISDIR(st.st_mode):
        raise RuntimeError(f"output directory is not a directory: {abs_path}")
    return abs_path


def _assert_safe_existing_dir(value: str | os.PathLike[str], label: str) -> Path:
    raw_path = _validate_path_arg(value, label)
    abs_path = Path(os.path.abspath(str(raw_path)))
    _assert_safe_ancestors(abs_path)
    st = os.lstat(abs_path)
    if _is_link_or_reparse(abs_path, st):
        raise RuntimeError(f"refusing symbolic link or junction directory for {label}: {abs_path}")
    if not stat.S_ISDIR(st.st_mode):
        raise RuntimeError(f"{label} must be an existing directory: {abs_path}")
    return abs_path


def _assert_safe_output_file(file_path: Path) -> None:
    raw = str(file_path)
    if "\x00" in raw or raw.endswith(("/", "\\")):
        raise ValueError(f"invalid output file path: {file_path}")
    _assert_safe_ancestors(file_path)
    try:
        st = os.lstat(file_path)
    except FileNotFoundError:
        return
    if _is_link_or_reparse(file_path, st):
        raise RuntimeError(f"refusing to overwrite symbolic link or reparse point: {file_path}")
    if stat.S_ISDIR(st.st_mode):
        raise RuntimeError(f"refusing to overwrite directory: {file_path}")
    if not stat.S_ISREG(st.st_mode):
        raise RuntimeError(f"refusing to overwrite non-regular file: {file_path}")


def _atomic_write_bytes(target: Path, data: bytes) -> None:
    if not isinstance(data, (bytes, bytearray)):
        raise TypeError("atomic write payload must be bytes")
    _assert_safe_output_file(target)
    parent = _assert_safe_output_dir(target.parent, "output parent directory")
    tmp_name = f".{target.name}.{os.getpid()}.{secrets.token_hex(8)}.tmp"
    tmp_path = parent / tmp_name
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
    if hasattr(os, "O_BINARY"):
        flags |= os.O_BINARY
    fd: int | None = None
    temp_created = False
    try:
        fd = os.open(tmp_path, flags, 0o644)
        temp_created = True
        view = memoryview(data)
        total = 0
        while total < len(view):
            written = os.write(fd, view[total:])
            if written <= 0:
                raise OSError("short write while writing temporary artifact")
            total += written
        os.close(fd)
        fd = None
        _assert_safe_output_file(target)
        os.replace(tmp_path, target)
    except BaseException:
        if fd is not None:
            try:
                os.close(fd)
            except OSError:
                pass
        if temp_created:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
        raise


def _assert_regular_source_file(base_root: Path, rel_path: Path) -> Path:
    if rel_path.is_absolute() or ".." in rel_path.parts or not rel_path.parts:
        raise RuntimeError(f"invalid relative package source path: {rel_path}")
    resolved_root = base_root.resolve()
    cursor = base_root
    for part in rel_path.parts[:-1]:
        cursor = cursor / part
        st = os.lstat(cursor)
        if _is_link_or_reparse(cursor, st):
            raise RuntimeError(f"refusing symbolic link or junction directory in package source: {rel_path}")
        if not stat.S_ISDIR(st.st_mode):
            raise RuntimeError(f"package source ancestor is not a directory: {rel_path}")
    src = cursor / rel_path.parts[-1]
    st = os.lstat(src)
    if _is_link_or_reparse(src, st) or not stat.S_ISREG(st.st_mode):
        raise RuntimeError(f"package source must be a regular file: {rel_path}")
    resolved_src = src.resolve()
    try:
        resolved_src.relative_to(resolved_root)
    except ValueError as exc:
        raise RuntimeError(f"package source escapes package root: {rel_path}") from exc
    return src


def _strip_toml_comment(line: str) -> str:
    in_quote: str | None = None
    escaped = False
    out: list[str] = []
    for ch in line:
        if in_quote is not None:
            out.append(ch)
            if in_quote == '"' and escaped:
                escaped = False
            elif in_quote == '"' and ch == "\\":
                escaped = True
            elif ch == in_quote:
                in_quote = None
            continue
        if ch in {'"', "'"}:
            in_quote = ch
            out.append(ch)
            continue
        if ch == "#":
            break
        out.append(ch)
    return "".join(out).strip()


def _parse_project_version_fallback(text: str) -> str:
    section = ""
    for raw in text.splitlines():
        line = _strip_toml_comment(raw)
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].strip()
            continue
        if section != "project" or "=" not in line:
            continue
        key, value = (part.strip() for part in line.split("=", 1))
        if key != "version":
            continue
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            return value[1:-1]
        raise RuntimeError(f"unsupported [project].version value: {value}")
    raise RuntimeError("pyproject.toml [project] has no version")


def _validate_version_string(version: object) -> str:
    if not isinstance(version, str) or not version:
        raise RuntimeError("pyproject.toml [project].version must be a non-empty string")
    if ".." in version or not _VERSION_PATTERN.fullmatch(version):
        raise RuntimeError(f"unsupported [project].version value: {version!r}")
    return version


def _project_version() -> str:
    """Read [project].version. This file is the build backend, so a hardcoded version is what gets published."""
    pyproject = _assert_regular_source_file(ROOT, Path("pyproject.toml"))
    text = pyproject.read_text(encoding="utf-8")
    if tomllib is not None:
        try:
            parsed = tomllib.loads(text)
        except ValueError as exc:
            raise RuntimeError(f"invalid pyproject.toml: {exc}") from exc
        project = parsed.get("project")
        if not isinstance(project, dict) or "version" not in project:
            raise RuntimeError("pyproject.toml [project] has no version")
        return _validate_version_string(project["version"])
    return _validate_version_string(_parse_project_version_fallback(text))


def _source_date_epoch() -> int:
    raw = os.environ.get("SOURCE_DATE_EPOCH")
    if raw is None or raw == "":
        return 0
    if not re.fullmatch(r"[0-9]+", raw):
        raise ValueError(f"SOURCE_DATE_EPOCH must be a non-negative integer, got {raw!r}")
    epoch = int(raw, 10)
    if epoch < 0 or epoch > _MAX_EPOCH:
        raise ValueError(f"SOURCE_DATE_EPOCH out of range: {epoch}")
    return epoch


def _zip_date_time(epoch: int) -> tuple[int, int, int, int, int, int]:
    clamped = min(max(epoch, _ZIP_MIN_EPOCH), _ZIP_MAX_EPOCH)
    tm = time.gmtime(clamped)
    return (tm.tm_year, tm.tm_mon, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec)


VERSION = _project_version()
DIST_INFO = f"{PACKAGE_NAME}-{VERSION}.dist-info"
WHEEL_NAME = f"{PACKAGE_NAME}-{VERSION}-py3-none-any.whl"
SDIST_NAME = f"{PACKAGE_NAME}-{VERSION}.tar.gz"


def get_requires_for_build_wheel(config_settings=None):
    return []


def get_requires_for_build_editable(config_settings=None):
    return []


def get_requires_for_build_sdist(config_settings=None):
    return []


def prepare_metadata_for_build_wheel(metadata_directory, config_settings=None):
    return _write_metadata_dir(metadata_directory)


def prepare_metadata_for_build_editable(metadata_directory, config_settings=None):
    return _write_metadata_dir(metadata_directory)


def build_wheel(wheel_directory, config_settings=None, metadata_directory=None):
    return _build_wheel(
        wheel_directory,
        editable=False,
        metadata_directory=metadata_directory,
    )


def build_editable(wheel_directory, config_settings=None, metadata_directory=None):
    return _build_wheel(
        wheel_directory,
        editable=True,
        metadata_directory=metadata_directory,
    )


def build_sdist(sdist_directory, config_settings=None):
    out_dir = _assert_safe_output_dir(sdist_directory, "sdist_directory")
    target = out_dir / SDIST_NAME
    root_name = f"{PACKAGE_NAME}-{VERSION}"
    epoch = _source_date_epoch()
    gzip_mtime = min(epoch, _GZIP_MAX_MTIME)

    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=gzip_mtime) as gz:
        with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as tar:
            for path in _iter_sdist_paths():
                rel = path.relative_to(ROOT)
                src = _assert_regular_source_file(ROOT, rel)
                st = os.lstat(src)
                data = src.read_bytes()
                arcname = f"{root_name}/{rel.as_posix()}"
                info = tarfile.TarInfo(name=arcname)
                info.size = len(data)
                info.mtime = epoch
                info.uid = 0
                info.gid = 0
                info.uname = ""
                info.gname = ""
                info.mode = 0o755 if (os.name != "nt" and bool(st.st_mode & 0o111)) else 0o644
                tar.addfile(info, io.BytesIO(data))

            pkg_info = _metadata_text().encode("utf-8")
            info = tarfile.TarInfo(name=f"{root_name}/PKG-INFO")
            info.size = len(pkg_info)
            info.mtime = epoch
            info.uid = 0
            info.gid = 0
            info.uname = ""
            info.gname = ""
            info.mode = 0o644
            tar.addfile(info, io.BytesIO(pkg_info))

    _atomic_write_bytes(target, buf.getvalue())
    return SDIST_NAME


def _build_wheel(
    wheel_directory: str | os.PathLike[str],
    *,
    editable: bool,
    metadata_directory: str | os.PathLike[str] | None = None,
) -> str:
    out_dir = _assert_safe_output_dir(wheel_directory, "wheel_directory")
    if metadata_directory is not None:
        _assert_safe_existing_dir(metadata_directory, "metadata_directory")
    target = out_dir / WHEEL_NAME
    epoch = _source_date_epoch()
    zip_dt = _zip_date_time(epoch)
    files: list[tuple[str, bytes]] = []

    if editable:
        src_dir = ROOT / "src"
        st = os.lstat(src_dir)
        if _is_link_or_reparse(src_dir, st) or not stat.S_ISDIR(st.st_mode):
            raise RuntimeError("editable source directory must be a non-symlink directory")
        source_path = str(src_dir.resolve())
        if any(ch in source_path for ch in ("\r", "\n", "\x00")):
            raise RuntimeError("editable source path must not contain newlines or NUL bytes")
        files.append((f"{PACKAGE_NAME}.pth", (source_path + "\n").encode("utf-8")))
    else:
        for rel_path in _wheel_files():
            src = _assert_regular_source_file(ROOT, rel_path)
            arcname = rel_path.relative_to("src").as_posix()
            files.append((arcname, src.read_bytes()))

    metadata_prefix = DIST_INFO
    files.append((f"{metadata_prefix}/METADATA", _metadata_text().encode("utf-8")))
    files.append((f"{metadata_prefix}/WHEEL", _wheel_text().encode("utf-8")))
    files.append((f"{metadata_prefix}/top_level.txt", b"knolo\n"))

    record_rows = []
    for arcname, data in files:
        digest = hashlib.sha256(data).digest()
        encoded = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        record_rows.append((arcname, f"sha256={encoded}", str(len(data))))
    record_rows.append((f"{metadata_prefix}/RECORD", "", ""))

    record_bytes = _render_record(record_rows)
    files.append((f"{metadata_prefix}/RECORD", record_bytes))

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arcname, data in files:
            zinfo = zipfile.ZipInfo(filename=arcname, date_time=zip_dt)
            zinfo.compress_type = zipfile.ZIP_DEFLATED
            zinfo.create_system = 3
            zinfo.external_attr = 0o644 << 16
            zf.writestr(zinfo, data)

    _atomic_write_bytes(target, buf.getvalue())
    return WHEEL_NAME


def _write_metadata_dir(metadata_directory: str | os.PathLike[str]) -> str:
    base_dir = _assert_safe_output_dir(metadata_directory, "metadata_directory")
    dist_info = _assert_safe_output_dir(base_dir / DIST_INFO, "dist-info directory")
    _atomic_write_bytes(dist_info / "METADATA", _metadata_text().encode("utf-8"))
    _atomic_write_bytes(dist_info / "WHEEL", _wheel_text().encode("utf-8"))
    _atomic_write_bytes(dist_info / "top_level.txt", b"knolo\n")
    return DIST_INFO


def _metadata_text() -> str:
    headers = [
        "Metadata-Version: 2.3",
        f"Name: {PACKAGE_NAME}",
        f"Version: {VERSION}",
        "Summary: Pure-Python runtime for mounting and querying .knolo packs.",
        "Author: Knolo",
        "License: Apache-2.0",
        "Requires-Python: >=3.10",
        "Description-Content-Type: text/markdown",
        "Provides-Extra: dev",
        'Requires-Dist: build>=1.2; extra == "dev"',
        'Requires-Dist: pytest>=8; extra == "dev"',
        'Requires-Dist: twine>=5; extra == "dev"',
    ]
    return "\n".join(headers) + "\n\n" + _read_readme().rstrip() + "\n"


def _wheel_text() -> str:
    return (
        textwrap.dedent(
            f"""\
        Wheel-Version: 1.0
        Generator: knolo-local-backend
        Root-Is-Purelib: true
        Tag: py3-none-any
        """
        ).strip()
        + "\n"
    )


def _read_readme() -> str:
    readme = _assert_regular_source_file(ROOT, Path("README.md"))
    return readme.read_text(encoding="utf-8")


def _wheel_files() -> list[Path]:
    return [
        Path("src/knolo/__init__.py"),
        Path("src/knolo/errors.py"),
        Path("src/knolo/models.py"),
        Path("src/knolo/runtime.py"),
        Path("src/knolo/tokenize.py"),
        Path("src/knolo/v5.py"),
        Path("src/knolo/py.typed"),
        Path("src/knolo/jsoncanon.py"),
        Path("src/knolo/kite.py"),
        Path("src/knolo/kar_model.py"),
        Path("src/knolo/kar_session.py"),
        Path("src/knolo/kar_cover.py"),
        Path("src/knolo/kar_eval.py"),
        Path("src/knolo/kar_closure.py"),
        Path("src/knolo/vqf_canonical.py"),
    ]


def _iter_sdist_paths() -> Iterable[Path]:
    paths: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(ROOT, topdown=True, followlinks=False):
        current_dir = Path(dirpath)
        kept_dirs: list[str] = []
        for dirname in sorted(dirnames):
            if dirname in _SDIST_SKIP_DIRS or dirname.endswith(".egg-info"):
                continue
            candidate_dir = current_dir / dirname
            try:
                st = os.lstat(candidate_dir)
            except OSError:
                continue
            if _is_link_or_reparse(candidate_dir, st) or not stat.S_ISDIR(st.st_mode):
                continue
            kept_dirs.append(dirname)
        dirnames[:] = kept_dirs

        for filename in sorted(filenames):
            if filename in _SDIST_SKIP_NAMES or filename.endswith(_SDIST_SKIP_SUFFIXES):
                continue
            candidate = current_dir / filename
            try:
                st = os.lstat(candidate)
            except OSError:
                continue
            if _is_link_or_reparse(candidate, st) or not stat.S_ISREG(st.st_mode):
                continue
            paths.append(candidate)

    paths.sort(key=lambda item: item.relative_to(ROOT).as_posix())
    yield from paths


def _render_record(rows: list[tuple[str, str, str]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerows(rows)
    return buf.getvalue().encode("utf-8")
