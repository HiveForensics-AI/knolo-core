#!/usr/bin/env python3
"""Verify http-resilience.v5 against pin.json, replay V5 EQL queries, and check fail-closed tampering."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
sys.path.insert(0, str(REPO_ROOT / "packages" / "core-python" / "src"))

from knolo import (
    InvalidKnowledgeImageError,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
    verify_knowledge_image_v5,
)

QUERIES = [
    'FROM runbook WHERE meta.topic = "idempotency" SEARCH "idempotency-key" LIMIT 5',
    'FROM * WHERE meta.severity = "critical" ORDER BY meta.priority ASC LIMIT 5',
    'FROM runbook WHERE meta.rfc = "rfc9110" ORDER BY meta.priority ASC LIMIT 5',
]


def main() -> int:
    pin = json.loads((HERE / "pin.json").read_text(encoding="utf-8"))
    raw = (HERE / "http-resilience.v5").read_bytes()
    actual_sha256 = "sha256-" + hashlib.sha256(raw).hexdigest()
    assert actual_sha256 == pin["sha256"], f"sha256 mismatch: {actual_sha256} != {pin['sha256']}"

    verification = verify_knowledge_image_v5(raw)
    assert verification.valid is True
    assert verification.state_root == pin["stateRoot"]
    assert verification.commit_digest == pin["commitDigest"]

    image = mount_knowledge_image_v5(raw)
    by_id = {obj.id: obj for obj in image.objects}

    report: dict[str, object] = {
        "verified": True,
        "sha256": actual_sha256,
        "stateRoot": verification.state_root,
        "commitDigest": verification.commit_digest,
        "queries": [],
    }
    query_reports = []
    for expr in QUERIES:
        res = query_knowledge_image_v5(image, expr)
        query_reports.append(
            {
                "query": expr,
                "planRoot": res.plan_root,
                "resultRoot": res.result_root,
                "hits": [
                    {
                        "objectId": hit.object_id,
                        "kind": hit.kind,
                        "source": by_id[hit.object_id].meta.get("source"),
                    }
                    for hit in res.hits
                ],
            }
        )
    report["queries"] = query_reports

    # Fail-closed tamper check: flip 1 bit in the payload and verify rejection
    tampered = bytearray(raw)
    tampered[-1] ^= 0x01
    try:
        verify_knowledge_image_v5(bytes(tampered))
    except InvalidKnowledgeImageError:
        report["tamperRejected"] = True
    else:
        raise AssertionError("Tampered V5 image was not rejected!")

    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
