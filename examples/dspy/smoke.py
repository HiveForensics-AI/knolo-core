"""Offline smoke check for the DSPy Knolo V5 retriever (no API key or network required)."""

from __future__ import annotations

import base64
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CORE_PYTHON_SRC = ROOT / "packages" / "core-python" / "src"
if str(CORE_PYTHON_SRC) not in sys.path:
    sys.path.insert(0, str(CORE_PYTHON_SRC))

from knolo import InvalidKnowledgeImageError  # noqa: E402
from retriever import KnoloV5Retriever  # noqa: E402

FIXTURE_PATH = ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"


def main() -> None:
    raw = base64.b64decode(FIXTURE_PATH.read_text(encoding="utf-8").strip(), validate=True)
    physical_pin = "sha256-" + hashlib.sha256(raw).hexdigest()

    # 1. Tampered physical pin must fail closed before mounting.
    try:
        KnoloV5Retriever(
            raw,
            expected_sha256="sha256-" + "0" * 64,
            expected_state_root=EXPECTED_STATE_ROOT,
        )
    except InvalidKnowledgeImageError as exc:
        if "IMAGE_INVALID" not in str(exc):
            raise SystemExit(f"unexpected pin error: {exc}") from exc
    else:
        raise SystemExit("retriever accepted an invalid physical sha256 pin")

    # 2. Valid pinned V5 image mounts and returns deterministic citations.
    rm = KnoloV5Retriever(
        raw,
        expected_sha256=physical_pin,
        expected_state_root=EXPECTED_STATE_ROOT,
        k=4,
    )
    lexical = rm("hello", k=4)
    if not lexical.passages or "hello" not in lexical.passages[0].lower():
        raise SystemExit(f"unexpected lexical passages: {lexical.passages!r}")
    if lexical.citations[0]["stateRoot"] != EXPECTED_STATE_ROOT:
        raise SystemExit(f"citation stateRoot mismatch: {lexical.citations!r}")

    eql = rm('FROM metadata SEARCH "hello" LIMIT 4', k=4)
    if len(eql.citations) != 1 or not eql.citations[0].get("resultRoot", "").startswith("sha256-"):
        raise SystemExit(f"unexpected EQL citations: {eql.citations!r}")

    json.dump(
        {
            "physicalDigest": rm.physical_digest,
            "stateRoot": rm.state_root,
            "commitDigest": rm.commit_digest,
            "passageCount": len(lexical.passages),
            "objectId": lexical.citations[0]["objectId"],
            "resultRoot": eql.citations[0]["resultRoot"],
            "modelCalled": False,
        },
        sys.stdout,
    )
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
