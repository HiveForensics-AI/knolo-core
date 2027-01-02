"""Optional V5 segments with nonzero flags are rejected, not left unverified."""

from __future__ import annotations

import base64
import hashlib
import struct
from pathlib import Path

import pytest

from knolo import InvalidKnowledgeImageError, mount_knowledge_image_v5, verify_knowledge_image_v5

FIXTURE_PATH = Path(__file__).resolve().parents[3] / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"


@pytest.fixture(scope="module")
def image_bytes() -> bytes:
    return base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip())


def _optional_segment(kind: int, flags: int, payload: bytes, digested: bytes) -> bytes:
    """A segment header whose digest covers `digested`, followed by `payload`."""
    header = b"KSEG" + struct.pack("<BBHQ", kind, 1, flags, len(payload))
    header += hashlib.sha256(b"knolo:segment:v1\x00" + digested).digest()
    return header + payload


@pytest.mark.parametrize("kind, flags", [(128, 0x0001), (129, 0x0001), (200, 0x0002), (255, 0x8000)])
def test_flagged_optional_segment_with_a_tampered_payload_is_rejected(image_bytes: bytes, kind: int, flags: int) -> None:
    image = image_bytes + _optional_segment(kind, flags, b"tampered", b"original")
    with pytest.raises(InvalidKnowledgeImageError, match="unsupported optional V5 segment flags"):
        mount_knowledge_image_v5(image)
    with pytest.raises(InvalidKnowledgeImageError, match="unsupported optional V5 segment flags"):
        verify_knowledge_image_v5(image)


@pytest.mark.parametrize("kind", [128, 129, 255])
def test_flagged_optional_segment_is_rejected_even_when_its_digest_matches(image_bytes: bytes, kind: int) -> None:
    image = image_bytes + _optional_segment(kind, 0x0001, b"payload", b"payload")
    with pytest.raises(InvalidKnowledgeImageError, match="unsupported optional V5 segment flags"):
        mount_knowledge_image_v5(image)


def test_unflagged_optional_segment_is_still_verified_and_skipped(image_bytes: bytes) -> None:
    original = mount_knowledge_image_v5(image_bytes)
    image = mount_knowledge_image_v5(image_bytes + _optional_segment(129, 0, b"payload", b"payload"))
    assert image.state_root == original.state_root
    assert image.segments[-1]["kind"] == 129
    assert image.segments[-1]["flags"] == 0


def test_unflagged_optional_segment_with_a_tampered_payload_is_still_rejected(image_bytes: bytes) -> None:
    with pytest.raises(InvalidKnowledgeImageError, match="segment digest mismatch"):
        mount_knowledge_image_v5(image_bytes + _optional_segment(129, 0, b"tampered", b"original"))
