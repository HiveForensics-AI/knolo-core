"""Command line for offline receipt bundle checks: python -m knolo.receipt_bundle_cli."""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

from .errors import KnoloError
from .receipt_bundle import (
    cite_receipt_bundle_v1,
    parse_receipt_bundle_json,
    verify_receipt_bundle_v1,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m knolo.receipt_bundle_cli",
        description=(
            "Verify or cite a portable knolo-receipt-bundle-v1 file against a local V5 image, "
            "offline. A receipt is an integrity check. It does not mean a claim is proven."
        ),
    )
    parser.add_argument("command", choices=("verify", "cite"))
    parser.add_argument("bundle", help="path to the receipt bundle JSON")
    parser.add_argument("--pack", required=True, help="path to the pinned V5 Knowledge Image")
    args = parser.parse_args(argv)
    try:
        with open(args.bundle, "rb") as handle:
            raw = handle.read()
        if args.command == "verify":
            output: Any = verify_receipt_bundle_v1(parse_receipt_bundle_json(raw), args.pack).to_dict()
        else:
            output = cite_receipt_bundle_v1(raw, args.pack).answer
    except (KnoloError, OSError, ValueError) as error:
        print(f"knolo receipt bundle: {error}", file=sys.stderr)
        return 1
    print(json.dumps(output, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
