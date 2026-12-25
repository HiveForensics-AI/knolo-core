"""Command line of the Python runtime: `python -m knolo --help`.

Commands, options and JSON keys are those of the npm CLI. There is no `knolo`
executable, because it would hide the npm one on PATH.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from . import __version__
from .errors import InvalidPackError, KnoloError
from .kar_session import KarVerification, verify_kar_dossier_v5, verify_kar_v5
from .models import KnowledgeImageV5, KnowledgeObjectV5, KnowledgeQueryResultV5, Pack
from .runtime import mount_pack_from_bytes, query
from .v5 import mount_knowledge_image_v5, query_knowledge_image_v5

_V4_MAGIC = b"KNLOV4\0\0"
_V5_MAGIC = b"KNLOV5\0\0"
_SNIPPET_LENGTH = 200


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        code = args.run(args) or 0
        sys.stdout.flush()
        return code
    except BrokenPipeError:
        # The reader, such as `head`, has all it wants. The interpreter flushes stdout
        # again at exit, so point it at a file that takes the rest.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return 0
    except (KnoloError, OSError, ValueError) as error:
        print(f"knolo: {error}", file=sys.stderr)
        return 1


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m knolo",
        description="Check, search and export Knolo packs (V1 to V3) and V5 Knowledge Images.",
    )
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(metavar="<command>", required=True)

    inspect = commands.add_parser("inspect", help="show the format, roots and contents of a file")
    inspect.add_argument("file")
    inspect.set_defaults(run=_inspect)

    verify = commands.add_parser("verify", help="check the structure of a file, and every digest of a V5 image")
    verify.add_argument("file")
    verify.set_defaults(run=_verify)

    search = commands.add_parser("query", help="answer a plain question, or run EQL on a V5 image")
    search.add_argument("query", metavar="<question|EQL>")
    search.add_argument("--pack", required=True, metavar="<file>")
    search.add_argument("--k", type=int, metavar="<number>", help="hits for a plain question (default 5)")
    search.add_argument("--json", action="store_true")
    search.set_defaults(run=_query)

    export = commands.add_parser("export", help="print every object or block as one line of JSON")
    export.add_argument("file")
    export.add_argument("--kind", metavar="<kind>", help="only V5 objects of this kind, such as chunk")
    export.set_defaults(run=_export)

    kar = commands.add_parser("kar", help="check a KAR result or dossier").add_subparsers(
        metavar="<command>", required=True
    )
    result = kar.add_parser("verify", help="evaluate again and compare with a result")
    for name in ("image", "graph", "plan", "result"):
        result.add_argument(f"--{name}", required=True, metavar="<file>")
    result.add_argument("--query", required=True, metavar="<text>")
    result.set_defaults(run=_kar_verify)
    dossier = kar.add_parser("dossier", help="check a dossier directory").add_subparsers(
        metavar="<command>", required=True
    )
    check = dossier.add_parser("verify", help="check a directory written by `knolo kar dossier build`")
    check.add_argument("directory")
    check.set_defaults(run=_kar_dossier_verify)
    return parser


def _mount(path: str) -> Pack | KnowledgeImageV5:
    data = Path(path).read_bytes()
    if data.startswith(_V5_MAGIC):
        return mount_knowledge_image_v5(data)
    try:
        return mount_pack_from_bytes(data)
    except InvalidPackError as error:
        if data.startswith(_V4_MAGIC):
            raise InvalidPackError(f"{path} is a V4 pack and could not be read: {error}") from error
        raise


def _inspect(args: argparse.Namespace) -> None:
    mounted = _mount(args.file)
    if isinstance(mounted, KnowledgeImageV5):
        kinds = Counter(obj.kind for obj in mounted.objects)
        contents = {"objects": len(mounted.objects), "events": len(mounted.events), "kinds": dict(sorted(kinds.items()))}
        _print_json({**_image_identity(mounted), **contents})
        return
    version, stats = mounted.meta.version, mounted.meta.stats
    counts = {"docs": stats.docs, "blocks": stats.blocks, "terms": stats.terms, "avgBlockLen": stats.avg_block_len}
    _print_json({"format": f"v{version}", "version": version, "stats": counts})


def _verify(args: argparse.Namespace) -> None:
    mounted = _mount(args.file)
    if isinstance(mounted, KnowledgeImageV5):
        _print_json({"verified": True, **_image_identity(mounted)})
        return
    contents = {"blocks": len(mounted.blocks), "terms": mounted.meta.stats.terms}
    _print_json({"verified": True, "format": f"v{mounted.meta.version}", **contents})


def _image_identity(image: KnowledgeImageV5) -> dict[str, Any]:
    return {
        "format": "v5-knowledge-image",
        "version": 5,
        "stateRoot": image.state_root,
        "commitDigest": image.commit_digest,
    }


def _query(args: argparse.Namespace) -> None:
    mounted = _mount(args.pack)
    path = os.path.abspath(args.pack)
    top_k = 5 if args.k is None else args.k
    if isinstance(mounted, Pack):
        payload = {"question": args.query, "packPath": path, "topK": top_k, "hits": _pack_hits(mounted, args.query, top_k)}
    else:
        payload = {"contract": "v5-knowledge-image", "query": args.query, "imagePath": path, "stateRoot": mounted.state_root}
        result = query_knowledge_image_v5(mounted, args.query, top_k=top_k)
        if isinstance(result, KnowledgeQueryResultV5):
            if args.k is not None:
                raise ValueError("V5 queries use EQL LIMIT. Put LIMIT in the query instead of --k.")
            payload.update(_eql_payload(mounted, result))
        else:
            payload["hits"] = [
                {
                    "objectId": hit.object_id,
                    "kind": hit.kind,
                    "source": _source(hit.meta) or hit.object_id,
                    "score": round(hit.score, 4),
                    "snippet": _snippet(hit.text),
                }
                for hit in result
            ]
    if args.json:
        _print_json(payload)
        return
    hits = payload["hits"]
    print(f"{len(hits)} hit(s)")
    for number, hit in enumerate(hits, 1):
        print(f"\n{number}. {hit.get('title') or hit['objectId']}")
        for key in ("kind", "source", "score", "snippet"):
            if key in hit:
                print(f"   {key}: {hit[key]}")


def _pack_hits(pack: Pack, question: str, top_k: int) -> list[dict[str, Any]]:
    return [
        {
            "title": pack.headings[hit.block_id] or hit.source or f"Block {hit.block_id}",
            "source": hit.source or "unknown",
            "score": round(hit.score, 4),
            "snippet": _snippet(hit.text),
        }
        for hit in query(pack, question, top_k=top_k)
    ]


def _eql_payload(image: KnowledgeImageV5, result: KnowledgeQueryResultV5) -> dict[str, Any]:
    objects = {obj.id: obj for obj in image.objects}
    raw_hits: list[dict[str, Any]] = []
    hits: list[dict[str, Any]] = []
    for hit in result.hits:
        obj = objects[hit.object_id]
        joined = {"joinedObjectIds": list(hit.joined_object_ids)} if hit.joined_object_ids else {}
        raw_hits.append({"objectId": hit.object_id, "kind": hit.kind, **joined})
        source = _source(obj.meta) or hit.object_id
        snippet = _snippet(obj.bytes.decode("utf-8", errors="replace"))
        hits.append({"objectId": hit.object_id, "kind": hit.kind, "source": source, "snippet": snippet, **joined})
    return {
        "planRoot": result.plan_root,
        "resultRoot": result.result_root,
        "plan": result.plan,
        "hits": hits,
        # The form that `knolo explain` and verifyKnowledgeQueryResultV5 check.
        "queryResult": {
            "version": result.version,
            "stateRoot": result.state_root,
            "plan": result.plan,
            "planRoot": result.plan_root,
            "hits": raw_hits,
            "resultRoot": result.result_root,
        },
    }


def _export(args: argparse.Namespace) -> None:
    mounted = _mount(args.file)
    if isinstance(mounted, KnowledgeImageV5):
        for obj in mounted.objects:
            if args.kind in (None, obj.kind):
                _print_line({"id": obj.id, "kind": obj.kind, "meta": obj.meta, "text": _utf8_or_none(obj.bytes)})
        return
    if args.kind is not None:
        raise ValueError("--kind selects objects of a V5 image. A pack has blocks only.")
    for index, text in enumerate(mounted.blocks):
        _print_line(
            {
                "blockId": index,
                "heading": mounted.headings[index],
                "source": mounted.doc_ids[index],
                "namespace": mounted.namespaces[index],
                "text": text,
            }
        )


def _kar_verify(args: argparse.Namespace) -> int:
    return _print_verdict(
        verify_kar_v5(
            Path(args.image).read_bytes(),
            _read_text(args.graph),
            args.query,
            _read_text(args.plan),
            _read_text(args.result),
        )
    )


def _kar_dossier_verify(args: argparse.Namespace) -> int:
    directory = Path(args.directory)
    evaluation = _read_text(directory / "result.json")
    result = json.loads(evaluation)
    proposition = result.get("proposition") if isinstance(result, dict) else None
    if not isinstance(proposition, str) or not proposition:
        raise ValueError(f"{directory / 'result.json'} has no proposition")
    return _print_verdict(
        verify_kar_dossier_v5(
            (directory / "knowledge.knolo").read_bytes(),
            _read_text(directory / "knowledge.kar.json"),
            proposition,
            _read_text(directory / "plan.json"),
            _read_text(directory / "manifest.json"),
            _read_text(directory / "certificate.json"),
            evaluation,
            _read_text(directory / "evidence.md"),
        )
    )


def _print_verdict(verdict: KarVerification) -> int:
    print(verdict.code)
    if not verdict.ok:
        print(verdict.reason)
    return 0 if verdict.ok else 1


def _source(meta: dict[str, Any]) -> str | None:
    return next((meta[key] for key in ("source", "docId") if isinstance(meta.get(key), str)), None)


def _snippet(text: str) -> str:
    # 200 UTF-16 units, like the npm CLI. A surrogate pair at the cut is left out.
    units = re.sub(r"\s+", " ", text).encode("utf-16-le")[: _SNIPPET_LENGTH * 2]
    return units.decode("utf-16-le", errors="ignore")


def _utf8_or_none(data: bytes) -> str | None:
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return None


def _read_text(path: str | Path) -> str:
    # Not read_text(): it would turn CRLF into LF, and the dossier check compares every byte.
    return Path(path).read_bytes().decode("utf-8")


def _print_json(value: dict[str, Any]) -> None:
    print(json.dumps(value, ensure_ascii=False, indent=2))


def _print_line(value: dict[str, Any]) -> None:
    print(json.dumps(value, ensure_ascii=False, default=bytes.hex))


if __name__ == "__main__":
    sys.exit(main())
