"""Exercise edition selection, receipt binding and the real in-memory skill reader."""

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from smoke import PINS, check_receipt, exercise
from fixture import reviewed
from knolo_skill import QUERY, decode, resolve


def response(data):
    return SimpleNamespace(isError=False, structuredContent=data)


class Tests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.pin = PINS["A"]
        self.source = reviewed("A")
        self.meta = dict(
            kind="chunk", objectId="settling-id", imageId="skills", stateRoot=self.pin.root
        )
        self.hit = dict(self.meta, match="all", receiptId="query-id", resultRoot="result-root")
        self.item = dict(
            self.meta,
            start=0,
            content="source: skills/settling/SKILL.md\n"
            "locator: lines 1-9\n\n" + self.source.rstrip("\n"),
        )
        self.ok = response(
            {"results": [dict(valid=True, byteSha256=self.pin.sha256, stateRoot=self.pin.root)]}
        )
        self.session = Mock()

    def skill(self):
        return decode(self.hit, self.item, self.pin, self.source)

    async def test_full_fetch(self):
        self.session.call_tool = AsyncMock(
            side_effect=[
                self.ok,
                response({"hits": [self.hit]}),
                response(self.item),
            ]
        )
        skill = await resolve(self.session, self.pin, self.source)
        self.assertEqual(skill, self.skill())
        self.assertEqual(
            [c.args[0] for c in self.session.call_tool.await_args_list],
            ["knolo_verify", "knolo_search", "knolo_get"],
        )

    def test_deep_agents_discovery_read_and_denied_edit(self):
        self.assertEqual(exercise(self.skill()), 10)

    async def test_wrong_edition_stops_before_search(self):
        self.session.call_tool = AsyncMock(return_value=self.ok)
        with self.assertRaisesRegex(ValueError, "wrong pinned"):
            await resolve(self.session, PINS["B"], reviewed("B"))
        self.session.call_tool.assert_awaited_once()

    async def test_ambiguous_query_stops_before_read(self):
        for hits in ([], [self.hit, self.hit]):
            self.session.call_tool = AsyncMock(side_effect=[self.ok, response({"hits": hits})])
            with self.assertRaisesRegex(ValueError, "unambiguous"):
                await resolve(self.session, self.pin, self.source)
            self.assertEqual(self.session.call_tool.await_count, 2)

    async def test_rejected_call(self):
        self.session.call_tool = AsyncMock(return_value=SimpleNamespace(isError=True))
        with self.assertRaisesRegex(ValueError, "rejected"):
            await resolve(self.session, self.pin, self.source)

    def test_selected_chunk_must_match(self):
        content = self.item["content"]
        for changed in (
            dict(start=7),
            dict(objectId="other"),
            dict(stateRoot=PINS["B"].root),
            dict(content=content[:-1]),
            dict(content=content + "extra"),
            dict(content=content.replace("settling/", "other/")),
        ):
            with self.subTest(field=next(iter(changed))), self.assertRaises(ValueError):
                decode(self.hit, {**self.item, **changed}, self.pin, self.source)

    def test_only_reviewed_edition_is_usable(self):
        with self.assertRaisesRegex(ValueError, "approved"):
            decode(self.hit, self.item, self.pin, reviewed("B"))
        with self.assertRaisesRegex(ValueError, "partial"):
            decode(dict(self.hit, match="any"), self.item, self.pin, self.source)

    def test_another_lookups_receipt_is_not_enough(self):
        check = dict(
            ok=True,
            decision="allow",
            integrity="record-and-replay",
            receiptId="query-id",
            stateRoot=self.pin.root,
            byteSha256=self.pin.sha256,
        )
        with TemporaryDirectory() as tmp:
            tools = Mock(home=Path(tmp))
            tools.run.return_value = json.dumps(check)
            result = dict(resultRoot="result-root", hits=[{"objectId": "another-object"}])
            record = dict(query=QUERY, queryResult=result)
            (tools.home / "receipt.json").write_text(
                json.dumps({"receipt": record}), encoding="utf-8"
            )
            with self.assertRaisesRegex(ValueError, "cover this lookup"):
                check_receipt(tools, Path(tmp) / "test.json", self.skill())


if __name__ == "__main__":
    unittest.main()
