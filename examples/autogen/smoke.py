"""Offline smoke test for the AutoGen / AG2 Knolo V5 integration.

No live model call, no network access, and no Node.js runtime required.
Exercises:
- Pinned V5 Knowledge Image mount & verification
- All four read-only Knolo tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`)
- Deterministic local audit receipt emission
- Fail-closed rejection on bad SHA-256 pin, tampered image bytes, and unwritable auditDir
"""

from __future__ import annotations

import hashlib
import json
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CORE_PYTHON_SRC = REPO_ROOT / "packages" / "core-python" / "src"
if str(CORE_PYTHON_SRC) not in sys.path:
    sys.path.insert(0, str(CORE_PYTHON_SRC))

EXAMPLE_DIR = Path(__file__).resolve().parent
if str(EXAMPLE_DIR) not in sys.path:
    sys.path.insert(0, str(EXAMPLE_DIR))

from knolo import InvalidKnowledgeImageError  # noqa: E402

import agent  # noqa: E402

EXPECTED_TOOLS = [
    "knolo_get",
    "knolo_search",
    "knolo_status",
    "knolo_verify",
]
FIXTURE_PATH = REPO_ROOT / "conformance" / "v5" / "knowledge-image-v5.fixture.base64"
EXPECTED_STATE_ROOT = (
    "sha256-bc419264f60822bb8c601f01eb3020671e78056f4e6403ab6db087911d25d694"
)
EXPECTED_OBJECT_ID = (
    "sha256-9be4abfdf50cd3d30a3bbcf0ada38f0b414849518ae465f32d415340f0545526"
)


def assert_bad_pin_rejected(image_path: Path) -> None:
    try:
        agent.PinnedKnoloRuntime(
            image_path=image_path,
            pin=agent.ImagePin(sha256="c" * 64),
        )
    except agent.PinMismatchError as exc:
        if "IMAGE_INVALID" not in str(exc):
            raise SystemExit(f"unexpected bad-pin error: {exc}")
        return
    raise SystemExit("bad SHA-256 pin was not rejected")


def assert_tampered_image_rejected(tmp_dir: Path, raw_bytes: bytes) -> None:
    tampered = bytearray(raw_bytes)
    tampered[-1] ^= 0xFF
    tampered_path = tmp_dir / "tampered.knolo"
    tampered_path.write_bytes(bytes(tampered))
    tampered_sha = hashlib.sha256(bytes(tampered)).hexdigest()
    try:
        agent.PinnedKnoloRuntime(
            image_path=tampered_path,
            pin=agent.ImagePin(sha256=tampered_sha),
        )
    except InvalidKnowledgeImageError:
        return
    raise SystemExit("tampered V5 Knowledge Image was not rejected")


def assert_audit_unavailable_rejected(
    tmp_dir: Path, image_path: Path, pin: agent.ImagePin
) -> None:
    blocker = tmp_dir / "not-a-directory"
    blocker.write_text("blocked", encoding="utf-8")
    blocked_runtime = agent.PinnedKnoloRuntime(
        image_path=image_path,
        pin=pin,
        audit_dir=blocker / "audit",
    )
    try:
        blocked_runtime.knolo_search("hello", top_k=1)
    except agent.AuditUnavailableError as exc:
        if "AUDIT_UNAVAILABLE" not in str(exc):
            raise SystemExit(f"unexpected audit error: {exc}")
        return
    raise SystemExit("unwritable auditDir was not rejected")


def main() -> None:
    if not FIXTURE_PATH.is_file():
        raise SystemExit(f"missing V5 conformance fixture: {FIXTURE_PATH}")

    raw_bytes = agent.load_image_bytes(FIXTURE_PATH)
    image_sha256 = hashlib.sha256(raw_bytes).hexdigest()
    pin = agent.ImagePin(sha256=image_sha256, state_root=EXPECTED_STATE_ROOT)

    with tempfile.TemporaryDirectory(prefix="knolo-autogen-smoke-") as tmp:
        tmp_dir = Path(tmp)
        audit_dir = tmp_dir / "audit"
        runtime = agent.PinnedKnoloRuntime(
            image_path=FIXTURE_PATH,
            pin=pin,
            audit_dir=audit_dir,
        )

        # 1. Tool registry check
        tool_names = sorted(fn.__name__ for fn in runtime.tools())
        if tool_names != EXPECTED_TOOLS:
            raise SystemExit(f"unexpected tool list: {tool_names}")

        # 2. Status check
        status_body = json.loads(runtime.knolo_status())
        if status_body.get("mounted") is not True or status_body.get("objectCount") != 1:
            raise SystemExit(f"unexpected status: {status_body!r}")

        # 3. Search check + receipt file verification
        search_body = json.loads(runtime.knolo_search("hello", top_k=5))
        hits = search_body.get("hits")
        receipts = search_body.get("receipts")
        if not isinstance(hits, list) or len(hits) != 1:
            raise SystemExit(f"unexpected hits: {hits!r}")
        if hits[0].get("objectId") != EXPECTED_OBJECT_ID:
            raise SystemExit(f"unexpected objectId: {hits[0]!r}")
        if hits[0].get("excerpt") != "hello":
            raise SystemExit(f"unexpected excerpt: {hits[0]!r}")
        if not isinstance(receipts, list) or not receipts:
            raise SystemExit("missing search receipt")
        receipt_id = receipts[0].get("receiptId")
        receipt_file = audit_dir / f"{receipt_id}.json"
        if not receipt_file.is_file():
            raise SystemExit(f"receipt file not written: {receipt_file}")
        stored_receipt = json.loads(receipt_file.read_text(encoding="utf-8"))
        if stored_receipt.get("version") != agent.RECEIPT_VERSION:
            raise SystemExit(f"unexpected receipt version: {stored_receipt!r}")

        # 4. Get check (hit + miss)
        get_body = json.loads(runtime.knolo_get(EXPECTED_OBJECT_ID))
        if get_body.get("text") != "hello":
            raise SystemExit(f"unexpected knolo_get body: {get_body!r}")
        miss_body = json.loads(runtime.knolo_get("sha256-" + "0" * 64))
        if miss_body.get("error") != "NOT_FOUND":
            raise SystemExit(f"expected NOT_FOUND, got: {miss_body!r}")

        # 5. Verify check
        verify_body = json.loads(runtime.knolo_verify())
        if verify_body.get("valid") is not True:
            raise SystemExit(f"verify failed: {verify_body!r}")
        if verify_body.get("stateRoot") != EXPECTED_STATE_ROOT:
            raise SystemExit(f"stateRoot mismatch: {verify_body!r}")

        # 6. Fail-closed checks
        assert_bad_pin_rejected(FIXTURE_PATH)
        assert_tampered_image_rejected(tmp_dir, raw_bytes)
        assert_audit_unavailable_rejected(tmp_dir, FIXTURE_PATH, pin)

        json.dump(
            {
                "tools": tool_names,
                "objectId": EXPECTED_OBJECT_ID,
                "excerpt": hits[0]["excerpt"],
                "receiptId": receipt_id,
                "stateRoot": verify_body["stateRoot"],
                "verified": True,
                "failClosedChecks": [
                    "bad_sha256_pin",
                    "tampered_v5_image",
                    "unwritable_audit_dir",
                ],
                "modelCalled": False,
            },
            sys.stdout,
        )
        sys.stdout.write("\n")


if __name__ == "__main__":
    main()
