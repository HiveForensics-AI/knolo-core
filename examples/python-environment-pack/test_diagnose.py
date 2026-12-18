"""Offline tests use synthetic metadata; the package must never be imported."""

import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("diagnose.py")


class DiagnoseTest(unittest.TestCase):
    def run_report(self, name, extra_path):
        return subprocess.run(
            [sys.executable, str(SCRIPT), name],
            env={**os.environ, "PYTHONPATH": str(extra_path)},
            capture_output=True, text=True, check=False,
        )

    def test_synthetic_distribution_without_executing_package_code(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            info = root / "example_diagnostic_package-1.2.3.dist-info"
            info.mkdir()
            (info / "METADATA").write_text(
                "Metadata-Version: 2.1\nName: example-diagnostic-package\nVersion: 1.2.3\n",
                encoding="utf-8",
            )
            package = root / "example_diagnostic_package"
            package.mkdir()
            (package / "__init__.py").write_text("raise RuntimeError('must not import me')\n", encoding="utf-8")
            result = self.run_report("example-diagnostic-package", root)
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(result.stdout)
            self.assertTrue(report["installed"])
            self.assertEqual(report["version"], "1.2.3")
            self.assertEqual(Path(report["location"]), root.resolve())
            self.assertEqual(report["executable"], sys.executable)
            self.assertEqual((package / "__init__.py").read_text(), "raise RuntimeError('must not import me')\n")

    def test_missing_distribution_is_a_clean_diagnostic(self):
        with tempfile.TemporaryDirectory() as directory:
            result = self.run_report("knolo-example-nonexistent-distribution-3498", directory)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertFalse(json.loads(result.stdout)["installed"])
            self.assertEqual(result.stderr, "")

    def test_blank_name_is_usage_error(self):
        with tempfile.TemporaryDirectory() as directory:
            result = self.run_report(" ", directory)
            self.assertEqual(result.returncode, 2)
            self.assertIn("must not be blank", result.stderr)
            self.assertNotIn("Traceback", result.stderr)

    def test_virtual_environment_status_uses_prefixes(self):
        spec = importlib.util.spec_from_file_location("environment_diagnostic", SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        from unittest.mock import patch
        with patch.object(module.sys, "prefix", "/synthetic/venv"), patch.object(module.sys, "base_prefix", "/synthetic/base"):
            self.assertTrue(module.diagnose("knolo-example-nonexistent-distribution-3498")["virtual_environment"])


if __name__ == "__main__":
    unittest.main()
