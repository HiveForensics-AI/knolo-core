"""Render a fixed local checkout path for a trusted Kestra worker."""
import json
from pathlib import Path
root=Path(__file__).resolve().parent
print((root/'flow.template.yml').read_text().replace('__DEMO_ROOT__',json.dumps(str(root))),end='')
