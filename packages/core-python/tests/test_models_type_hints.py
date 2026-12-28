from __future__ import annotations

import inspect
import typing
import unittest

from knolo.models import KnowledgeImageV5, KnowledgeObjectV5


class ModelsTypeHintsTest(unittest.TestCase):
    def test_v5_bytes_field_annotations_resolve_to_builtin_bytes(self) -> None:
        for cls in (KnowledgeObjectV5, KnowledgeImageV5):
            with self.subTest(cls=cls.__name__):
                hints = typing.get_type_hints(cls)
                self.assertIs(hints["bytes"], bytes)

                annotations = inspect.get_annotations(cls, eval_str=True)
                self.assertIs(annotations["bytes"], bytes)


if __name__ == "__main__":
    unittest.main()
