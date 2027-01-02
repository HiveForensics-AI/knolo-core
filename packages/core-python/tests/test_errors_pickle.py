from __future__ import annotations

import copy
import pickle

from knolo.errors import KarRunError


class _SubKarRunError(KarRunError):
    pass


def test_kar_run_error_survives_pickle_and_deepcopy() -> None:
    for original in (
        KarRunError("KAR_PLAN_INVALID", "Plan must include version."),
        KarRunError("KAR_EMPTY", ""),
        _SubKarRunError("KAR_SUB", "subclass message"),
    ):
        for protocol in range(pickle.HIGHEST_PROTOCOL + 1):
            restored = pickle.loads(pickle.dumps(original, protocol=protocol))
            assert type(restored) is type(original)
            assert restored.code == original.code
            assert str(restored) == str(original)

        cloned = copy.deepcopy(original)
        assert type(cloned) is type(original)
        assert cloned.code == original.code
        assert str(cloned) == str(original)
