"""Report Python installation identity without importing the inspected package."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import sys
from pathlib import Path
from typing import Any


def diagnose(distribution: str) -> dict[str, Any]:
    """Inspect distribution metadata for the interpreter running this function.

    This neither imports package code nor installs, removes or repairs anything.
    Distribution names (for example Pillow) need not equal import names (PIL).
    """
    report: dict[str, Any] = {
        "executable": sys.executable,
        "prefix": sys.prefix,
        "base_prefix": sys.base_prefix,
        "virtual_environment": sys.prefix != sys.base_prefix,
        "distribution": distribution,
        "installed": False,
    }
    try:
        installed = importlib.metadata.distribution(distribution)
    except importlib.metadata.PackageNotFoundError:
        return report
    version = installed.metadata.get("Version")
    if not version or not version.strip():
        raise ValueError("missing Version in distribution metadata")
    # ZIP-backed distributions return a zipfile.Path, not an os.PathLike.
    location = str(installed.locate_file(""))
    report.update(
        installed=True,
        version=version,
        location=str(Path(location).resolve()),
    )
    return report


def main(argv: list[str] | None = None) -> int:
    """Print one JSON report; a missing distribution is a result, not a crash."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("distribution", help="Installed distribution name, not a Python import expression")
    parser.add_argument(
        "--summary", action="store_true",
        help="Only print Python version, virtual environment status and package presence",
    )
    args = parser.parse_args(argv)
    if not args.distribution.strip():
        parser.error("distribution must not be blank")
    try:
        report = diagnose(args.distribution)
    except (OSError, ValueError) as exc:
        detail = "" if args.summary else f": {exc}"
        print(f"Cannot read distribution metadata{detail}", file=sys.stderr)
        return 1
    if args.summary:
        # Allowlist fields so new metadata cannot silently enter shared output.
        report = {
            "python": ".".join(map(str, sys.version_info[:3])),
            "virtual_environment": report["virtual_environment"],
            "installed": report["installed"],
        }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
