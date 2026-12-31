"""Run capture and evaluation in separate processes with one disposable store."""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    with tempfile.TemporaryDirectory(prefix="knolo mlflow ") as scratch:
        # Don't inherit a tracking server, OTLP exporter or model credentials.
        names = ("PATH", "SYSTEMROOT", "WINDIR", "PATHEXT", "LANG", "LC_ALL")
        env = {k: os.environ[k] for k in names if k in os.environ}
        env.update(
            HOME=scratch,
            USERPROFILE=scratch,
            TMPDIR=scratch,
            TEMP=scratch,
            TMP=scratch,
            MLFLOW_TRACKING_URI="sqlite:///tracking.db",
            MLFLOW_DISABLE_TELEMETRY="true",
            MLFLOW_ENABLE_ASYNC_TRACE_LOGGING="false",
        )
        for step in ("record", "evaluate"):
            subprocess.run(
                [sys.executable, "-B", HERE / "demo.py", step],
                cwd=scratch,
                env=env,
                check=True,
                timeout=120,
            )


if __name__ == "__main__":
    main()
