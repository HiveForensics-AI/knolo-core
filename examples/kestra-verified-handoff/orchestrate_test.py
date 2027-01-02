import json
import os
import tempfile
import unittest
from pathlib import Path
from orchestrate import EXPECTED, release, SCENARIOS

class HandoffTests(unittest.TestCase):
    def test_exact_fixed_scenarios(self):
        self.assertEqual(set(SCENARIOS), {'valid','unrelated','partial','corrupt'})

    def _case(self, decision, scenario, succeeds):
        cwd=Path.cwd()
        with tempfile.TemporaryDirectory() as d:
            try:
                os.chdir(d)
                Path('decision.json').write_text(json.dumps(decision))
                if succeeds:
                    release(scenario)
                    self.assertEqual(json.loads(Path('handoff.json').read_text())['handoff'],EXPECTED)
                else:
                    with self.assertRaises(RuntimeError): release(scenario)
                    self.assertFalse(Path('handoff.json').exists())
            finally: os.chdir(cwd)

    def test_exact_allowed_handoff(self):
        self._case({'id':'valid','verdict':'ALLOW','plan':EXPECTED,'receiptId':'qr_example'},'valid',True)

    def test_hold_does_not_emit(self):
        for s in ('unrelated','partial','corrupt'):
            with self.subTest(s=s):
                self._case({'id':s,'verdict':'HOLD','plan':EXPECTED,'receiptId':'qr_example'},s,False)

    def test_mismatched_id_or_incomplete_plan_does_not_emit(self):
        for d in ({'id':'partial','verdict':'ALLOW','plan':EXPECTED}, {'id':'valid','verdict':'ALLOW','plan':{'format':'label-format-v2'}}, {'id':'valid','verdict':'HOLD','plan':EXPECTED}):
            with self.subTest(d=d): self._case(d,'valid',False)

if __name__ == '__main__': unittest.main()
