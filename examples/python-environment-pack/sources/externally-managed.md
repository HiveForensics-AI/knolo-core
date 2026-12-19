# Externally managed Python

License: Apache-2.0. Original example material; no private feed or transcripts.

An externally-managed-environment error means the interpreter's installation is managed outside pip. Create an isolated virtual environment instead of changing that installation:

    python3 -m venv .venv
    .venv/bin/python -m pip install YOUR_PACKAGE

On Windows the environment interpreter is .venv\Scripts\python.exe. If venv creation fails, stop and inspect that error; do not assume the directory contains a working interpreter. A virtual environment isolates installed packages, not filesystem or network access.
