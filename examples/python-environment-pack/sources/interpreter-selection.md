# Selecting the installation interpreter

License: Apache-2.0. Original example material.

Use the venvselector diagnostic when pip reports a package installed but the program cannot import it. Print the executable used by the failing program:

    python -c "import sys; print(sys.executable)"

Use that exact executable with -m pip --version and -m pip show YOUR_PACKAGE. Compare the reported installation location. Prefer EXACT_INTERPRETER -m pip install YOUR_PACKAGE over a bare pip command, whose executable may belong to another Python installation. Do not print environment variables or credentials in a public troubleshooting report.
