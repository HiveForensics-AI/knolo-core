import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from bridge import READ_ONLY, discover_tools


def page(names, cursor=None):
    return SimpleNamespace(
        tools=[SimpleNamespace(name=name) for name in names], nextCursor=cursor
    )


class DiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def test_paginates_and_filters(self):
        session = SimpleNamespace(list_tools=AsyncMock(side_effect=[
            page(["knolo_search", "unrelated"], "next"),
            page(sorted(READ_ONLY - {"knolo_search"})),
        ]))
        with patch("bridge.dspy.Tool.from_mcp_tool", side_effect=lambda _, tool: tool.name):
            tools = await discover_tools(session)
        self.assertEqual(set(tools), READ_ONLY)
        self.assertEqual([c.kwargs["cursor"] for c in session.list_tools.await_args_list],
                         [None, "next"])

    async def test_missing_tools_fail_before_agent_runs(self):
        session = SimpleNamespace(list_tools=AsyncMock(return_value=page([])))
        with self.assertRaisesRegex(ValueError, "Missing required Knolo tools"):
            await discover_tools(session)

    async def test_repeated_cursor_fails(self):
        session = SimpleNamespace(list_tools=AsyncMock(side_effect=[
            page([], "next"), page([], "next"),
        ]))
        with self.assertRaisesRegex(ValueError, "Repeated cursor"):
            await discover_tools(session)

    async def test_duplicate_tool_fails(self):
        session = SimpleNamespace(list_tools=AsyncMock(side_effect=[
            page(["knolo_search"], "next"), page(["knolo_search"]),
        ]))
        with patch("bridge.dspy.Tool.from_mcp_tool"):
            with self.assertRaisesRegex(ValueError, "Duplicate Knolo tool"):
                await discover_tools(session)


if __name__ == "__main__":
    unittest.main()
