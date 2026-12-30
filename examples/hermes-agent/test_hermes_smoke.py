"""Standard-library regressions for the disposable Hermes home."""
from pathlib import Path
import os
import tempfile
import unittest
from unittest.mock import patch

from hermes_smoke import require_fresh_home


class FreshHomeTest(unittest.TestCase):
    def test_relative_home_resolves_before_constructing_config(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            root = Path(directory).resolve()
            home = root / "hermes"
            home.mkdir()
            relative = os.path.relpath(home, Path.cwd())
            with patch.dict(os.environ, {"HOME": str(root), "HERMES_HOME": relative}):
                resolved = require_fresh_home()
            self.assertTrue(resolved.is_absolute())
            self.assertEqual(resolved, home)
            with tempfile.TemporaryDirectory(dir=resolved) as child:
                self.assertTrue(Path(child).is_absolute())


if __name__ == "__main__":
    unittest.main()
