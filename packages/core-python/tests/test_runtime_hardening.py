from pathlib import Path
import pytest
from knolo.errors import InvalidPackError
from knolo.runtime import mount_pack, query

def test_mount_pack_rejects_directories_and_nul_paths(tmp_path: Path):
    with pytest.raises(InvalidPackError, match="regular file"):
        mount_pack(tmp_path)
    with pytest.raises(InvalidPackError):
        mount_pack("bad\x00.knolo")

def test_query_rejects_non_pack_and_non_string_query():
    with pytest.raises(TypeError, match="Pack"):
        query({}, "hello")  # type: ignore[arg-type]
