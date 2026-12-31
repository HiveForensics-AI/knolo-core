# SPDX-License-Identifier: Apache-2.0
import unittest
from unittest.mock import AsyncMock
from mcp.types import ErrorData, CONNECTION_CLOSED
from mcp.shared.exceptions import McpError
from smoke import expect_rejection


class RejectionTests(unittest.IsolatedAsyncioTestCase):
    async def test_unrelated_failures_propagate(self):
        for error in [
            AssertionError("tool mismatch"),
            RuntimeError("other failure"),
            McpError(ErrorData(code=CONNECTION_CLOSED, message="other failure")),
        ]:
            with self.subTest(error=error):
                with self.assertRaises(type(error)) as raised:
                    await expect_rejection(AsyncMock(side_effect=error)())
                self.assertIs(raised.exception, error)

    async def test_successful_registration_fails_bad_pin_probe(self):
        with self.assertRaisesRegex(AssertionError, "unexpectedly initialized"):
            await expect_rejection(AsyncMock(return_value=[])())
