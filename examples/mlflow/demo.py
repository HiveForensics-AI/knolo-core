"""Record four support answers, then assess the evidence from persisted traces."""

import asyncio
import json
import os
import subprocess
import sys
from pathlib import Path

import mlflow
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mlflow.entities import SpanType

from evidence import ROOT, SERVER, ReceiptMismatch, assess, replay, trace_search

HERE = Path(__file__).resolve().parent
STORE = Path.cwd()
BASE = STORE / "knolo-mcp.json"
REVISION = STORE / "revised.json"
EXPERIMENT = "knolo-refund-sources"
CASES = [
    ("original", BASE, "enterprise refunds", "expected_source"),
    ("bad-rewrite", BASE, "monthly plans", "different_source"),
    ("miss", BASE, "unlistedqix", "no_hit"),
    ("changed-policy", REVISION, "enterprise refunds", "different_release"),
]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


async def record():
    prepare = ROOT / "examples/google_adk_python/prepare-fixture.mjs"
    subprocess.run(["node", prepare, STORE], check=True, capture_output=True)
    subprocess.run(["node", HERE / "revision.mjs", BASE], check=True)
    experiment = mlflow.create_experiment(
        EXPERIMENT, artifact_location=(STORE / "artifacts").as_uri()
    )
    mlflow.set_experiment(experiment_id=experiment)
    for config in (BASE, REVISION):
        server = StdioServerParameters(
            command="node", args=[str(SERVER), "--config", str(config)]
        )
        async with stdio_client(server) as (r, w), ClientSession(r, w) as client:
            await client.initialize()
            for label, source, query, _ in CASES:
                if config != source:
                    continue
                with mlflow.start_span(
                    "refund_check", span_type=SpanType.CHAIN
                ) as root:
                    root.set_inputs({"case": label})
                    await trace_search(client, config, "support-policy", query)
                    # A fixed response makes every answer-only check look green.
                    root.set_outputs({"days": 30})


def traces():
    experiment = mlflow.get_experiment_by_name(EXPERIMENT)
    return mlflow.search_traces(
        locations=[experiment.experiment_id], return_type="list"
    )


def support_spans(trace):
    [root] = [s for s in trace.data.spans if s.name == "refund_check"]
    [search] = [s for s in trace.data.spans if s.name == "knolo_search"]
    if search.parent_id != root.span_id:
        raise AssertionError("Retrieval has the wrong parent")
    return root, search


def check_mislinked_trace(captured, images, approved):
    # A common import mistake pairs one trace's results with another receipt.
    # Both bundles still verify individually, even on the same image.
    spans = {}
    for trace in captured:
        root, search = support_spans(trace)
        spans[root.inputs["case"]] = search
    try:
        replay(
            spans["original"].attributes,
            spans["bad-rewrite"].outputs,
            STORE,
            images,
            approved,
        )
    except ReceiptMismatch:
        return
    raise AssertionError("The wrong result was attached to a valid receipt")


def evaluate():
    approved = read(HERE / "approved.json")
    images = {}
    for config in (BASE, REVISION):
        [mount] = read(config)["mounts"]
        images[mount["stateRoot"]] = Path(mount["path"])
    captured = traces()
    for trace in captured:
        assess(trace, STORE, images, approved)
    check_mislinked_trace(captured, images, approved)

    # Read MLflow's saved assessments instead of trusting our in-memory results.
    results = {}
    for trace in traces():
        root, search = support_spans(trace)
        [feedback] = [a for a in trace.info.assessments if a.name == "knolo_source"]
        if feedback.span_id != search.span_id or root.outputs != {"days": 30}:
            raise AssertionError("Feedback must point at the retrieval for this answer")
        label = root.inputs["case"]
        if label in results:
            raise AssertionError("Duplicate trace for " + label)
        serialized = json.dumps(trace.to_dict()).casefold()
        if (
            any(q in serialized for _, _, q, _ in CASES)
            or "available within" in serialized
        ):
            raise AssertionError("Query or excerpt found in MLflow")
        results[label] = feedback.value
    expected = {label: verdict for label, _, _, verdict in CASES}
    if results != expected:
        raise AssertionError(results)
    print(json.dumps(results, sort_keys=True))


if __name__ == "__main__":
    if os.environ.get("MLFLOW_TRACKING_URI") != "sqlite:///tracking.db":
        raise SystemExit("Use smoke.py to create an isolated local store.")
    if sys.argv[1:] == ["record"]:
        asyncio.run(record())
    elif sys.argv[1:] == ["evaluate"]:
        evaluate()
    else:
        raise SystemExit("Use smoke.py.")
