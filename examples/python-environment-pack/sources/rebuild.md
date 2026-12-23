# Recreating an environment

License: Apache-2.0. Original example material.

Treat a virtual environment as disposable installation state, not a source backup. Keep project code and dependency declarations outside it. Before replacing an environment, identify the intended interpreter and retain the project's dependency specification. Create a new environment in a new directory, install from that specification, and run the project's tests before switching launch commands. Do not delete a directory merely because it is named .venv: first confirm it contains no project data. Reinstall rather than copying an environment between machines.
