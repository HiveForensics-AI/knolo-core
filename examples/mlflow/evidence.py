"""Link one pinned Knolo search to a local MLflow trace and replay it later."""

import json
import re
import subprocess
from pathlib import Path

import mlflow
from mlflow.entities import AssessmentSource, AssessmentSourceType, SpanType

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "packages/cli/bin/knolo.mjs"
SERVER = ROOT / "packages/mcp/bin/knolo-mcp.mjs"


def receipt_file(directory, receipt_id):
    if not re.fullmatch(r"qr_[a-f0-9]{24}", receipt_id):
        raise ValueError("Expected a Knolo query receipt ID")
    return directory / f"{receipt_id}.bundle.json"


def receipt(*args):
    result = subprocess.run(
        ["node", CLI, "receipt", *args],
        check=True,
        capture_output=True,
        encoding="utf-8",
        timeout=30,
    )
    return json.loads(result.stdout)


async def trace_search(client, config, image_id, query):
    """Single-mount top-1 adapter. Keep query text and excerpts out of MLflow."""
    with mlflow.start_span(name="knolo_search", span_type=SpanType.RETRIEVER) as span:
        result = await client.call_tool(
            "knolo_search", {"imageIds": [image_id], "query": query, "limit": 1}
        )
        if result.isError:
            raise RuntimeError("knolo_search failed")
        body = result.structuredContent or json.loads(result.content[0].text)
        [ref] = body["receipts"]  # Even a miss has a query receipt.
        if ref["imageId"] != image_id or len(body["hits"]) > 1:
            raise ValueError("Expected one mount and at most one hit")
        rid = ref["receiptId"]
        documents = []
        for hit in body["hits"]:
            if any(hit[k] != ref[k] for k in ("imageId", "stateRoot", "receiptId")):
                raise ValueError("Hit and receipt disagree")
            location = {k: hit[k] for k in ("objectId", "start", "end")}
            documents.append({"page_content": "[withheld]", "metadata": location})

        bundle = receipt_file(config.parent, rid)
        receipt("export", rid, "--config", config, "--out", bundle)
        span.set_attribute("knolo.receipt_id", rid)
        span.set_attribute("knolo.image_id", image_id)
        span.set_attribute("knolo.state_root", ref["stateRoot"])
        span.set_outputs(documents)
        return body["hits"]


class ReceiptMismatch(ValueError):
    """A valid receipt was paired with another retrieval."""


def replay(attrs, outputs, directory, images, approved):
    """Check trace correspondence first, then apply an independent source rubric."""
    rid = attrs["knolo.receipt_id"]
    bundle = receipt_file(directory, rid)
    # Resolve through the host's local inventory. The trace supplies no path.
    image = images[attrs["knolo.state_root"]]
    report = receipt("verify", bundle, "--pack", image)
    if not (
        report["ok"]
        and report["decision"] == "allow"
        and report["integrity"] == "record-and-replay"
        and report["receiptId"] == rid
        and report["stateRoot"] == attrs["knolo.state_root"]
    ):
        raise ValueError("The replay does not identify this search")

    record = json.loads(bundle.read_text(encoding="utf-8"))["receipt"]
    observed = [doc["metadata"] for doc in outputs]
    if record["imageId"] != attrs["knolo.image_id"] or record["returned"] != observed:
        raise ReceiptMismatch("The recorded retrieval differs from the query receipt")

    if record["imageId"] != approved["imageId"] or any(
        report[k] != approved[k] for k in ("byteSha256", "stateRoot")
    ):
        return "different_release"
    if not observed:
        return "no_hit"
    return "expected_source" if observed == approved["returned"] else "different_source"


def assess(trace, directory, images, approved):
    [span] = [s for s in trace.data.spans if s.name == "knolo_search"]
    verdict = replay(span.attributes, span.outputs, directory, images, approved)
    mlflow.log_feedback(
        trace_id=trace.info.trace_id,
        span_id=span.span_id,
        name="knolo_source",
        value=verdict,
        source=AssessmentSource(
            source_type=AssessmentSourceType.CODE, source_id="knolo-replay"
        ),
    )
    return verdict
