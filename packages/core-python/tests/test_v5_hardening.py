from pathlib import Path
import pytest
from knolo.errors import InvalidKnowledgeImageError
from knolo.v5 import mount_knowledge_image_v5, parse_knowledge_query_v5, query_knowledge_image_v5

def test_mount_v5_rejects_directory_and_nul_paths(tmp_path: Path):
    with pytest.raises(InvalidKnowledgeImageError, match="regular file"):
        mount_knowledge_image_v5(tmp_path)
    with pytest.raises(InvalidKnowledgeImageError):
        mount_knowledge_image_v5("bad\x00.v5")

def test_query_and_parse_v5_reject_non_string_inputs():
    with pytest.raises(ValueError, match="query must be a string"):
        query_knowledge_image_v5(b"", 123)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="kind must be a string"):
        query_knowledge_image_v5(b"", "hello", kind=42)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="expression must be a string"):
        parse_knowledge_query_v5(None)  # type: ignore[arg-type]
