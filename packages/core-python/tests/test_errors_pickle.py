from __future__ import annotations

import copy
import pickle

from knolo.errors import KarRunError


def test_kar_run_error_survives_pickle_and_deepcopy():
    original = KarRunError("KAR_PLAN_INVALID", "Plan must include version.")

    for protocol in range(pickle.HIGHEST_PROTOCOL + 1):
        restored = pickle.loads(pickle.dumps(original, protocol=protocol))
        assert isinstance(restored, KarRunError)
        assert restored.code == "KAR_PLAN_INVALID"
        assert str(restored) == "Plan must include version."

    cloned = copy.deepcopy(original)
    assert isinstance(cloned, KarRunError)
    assert cloned.code == "KAR_PLAN_INVALID"
    assert str(cloned) == "Plan must include version."
