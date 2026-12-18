# Activation is optional

License: Apache-2.0. Original example material.

Activation changes the current shell's command lookup; it is not required to use a virtual environment. If an editor, scheduled job or subprocess ignores the activated shell, invoke .venv/bin/python directly (Windows: .venv\Scripts\python.exe). A new shell may have different command lookup. Check sys.executable inside the process that actually fails, rather than relying on a prompt prefix.
