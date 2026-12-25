"""Python side of the differential conformance run. See README.md."""

from __future__ import annotations

import json
import sys

from knolo import (
    KarRunError,
    create_kar_dossier_v5,
    derive_kite_world,
    evaluate_kar_v5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)
from knolo.kite import certificate_json


def lines(*items: object) -> str:
    return "\n".join(str(item) for item in items)


def run_image(image: bytes) -> str:
    mounted = mount_knowledge_image_v5(image)
    return lines(
        mounted.state_root,
        mounted.commit_digest,
        mounted.active_superblock,
        mounted.commit["sequence"],
        len(mounted.segments),
        *(
            f"object {item.id} {item.kind.encode().hex()} {item.bytes.hex()}"
            for item in mounted.objects
        ),
        *(f"event {item['id']} {item['actorCounter']}" for item in mounted.events),
    )


def run_query(image: bytes, expression: str) -> str:
    # `query_knowledge_image_v5` treats text that is not EQL as a search, so ask
    # the parser first. The other runtimes only accept EQL here.
    from knolo import parse_knowledge_query_v5
    from knolo.v5 import _query_eql

    parse_knowledge_query_v5(expression)
    result = _query_eql(image, expression)
    return lines(
        result.plan_root,
        result.result_root,
        *(hit.object_id for hit in result.hits),
    )


def run_kar(image: bytes, sidecar: str, proposition: str, plan: str) -> str:
    evaluation = evaluate_kar_v5(image, sidecar, proposition, plan)
    dossier = create_kar_dossier_v5(image, sidecar, proposition, plan)
    return (
        f'{{"evaluation":{evaluation.json},"karRoot":{json.dumps(evaluation.kar_root)},'
        f'"manifest":{dossier.manifest_json},"markdown":{json.dumps(dossier.markdown)}}}'
    )


def run_kite(world: str) -> str:
    derived = derive_kite_world(world)
    return json.dumps(
        [
            derived.verdict,
            derived.base_world,
            derived.agrees,
            derived.witness,
            derived.worlds_checked,
            derived.variants_checked,
            derived.counterfactual_changes,
            derived.invariance_root,
            derived.negative_collections,
            derived.obligation_ids,
            derived.source_partitions,
            derived.met,
            derived.unmet,
        ],
        ensure_ascii=False,
        separators=(",", ":"),
    )


BINARY = {"image": 1, "query": 1, "kar": 1, "kite": 0}
RUN = {
    "image": run_image,
    "query": run_query,
    "kar": run_kar,
    "kite": run_kite,
}


def main() -> None:
    for line in sys.stdin:
        case, operation, *fields = line.rstrip("\n").split("\t")
        raw = [bytes.fromhex(field) for field in fields]
        args = [
            item if index < BINARY[operation] else item.decode("utf-8")
            for index, item in enumerate(raw)
        ]
        try:
            outcome, text = "ok", RUN[operation](*args)
        except KarRunError as error:
            outcome, text = "error", error.code
        except ValueError as error:
            outcome, text = "error", str(error)
        except Exception as error:  # noqa: BLE001 - an untyped escape is itself a finding
            from knolo import KnoloError

            outcome = "error" if isinstance(error, KnoloError) else "crash"
            text = f"{type(error).__name__}: {error}"
        payload = text.encode("utf-8", errors="backslashreplace").hex()
        sys.stdout.write(f"{case}\t{outcome}\t{payload}\n")
    sys.stdout.flush()


if __name__ == "__main__":
    main()
