"""VQF-1 bodies must equal the canonical encoding of what they decode to."""

import base64
import json
from pathlib import Path

import pytest

from knolo.v5 import InvalidKnowledgeImageError, mount_knowledge_image_v5

VECTORS = json.loads(
    (Path(__file__).resolve().parents[3] / "conformance" / "vqf1" / "noncanonical-bodies.json").read_text(encoding="utf-8")
)


def test_the_canonical_form_of_the_shared_vectors_mounts():
    image = mount_knowledge_image_v5(base64.b64decode(VECTORS["canonical"]))
    assert image.state_root == VECTORS["stateRoot"]


@pytest.mark.parametrize("vector", VECTORS["noncanonical"], ids=lambda vector: vector["name"])
def test_rejects_a_noncanonical_body(vector):
    with pytest.raises(InvalidKnowledgeImageError, match="noncanonical VQF"):
        mount_knowledge_image_v5(base64.b64decode(vector["image"]))
