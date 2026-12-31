# SPDX-License-Identifier: Apache-2.0
import unittest
from unittest.mock import AsyncMock
from agents.exceptions import UserError
from smoke import expect_rejection


class RejectionTests(unittest.IsolatedAsyncioTestCase):
    async def test_unrelated_failures_propagate(self):
        for error in [
            AssertionError("tool mismatch"),
            RuntimeError("other failure"),
            UserError("unrelated agent error"),
        ]:
            with self.subTest(error=error):
                with self.assertRaises(type(error)) as raised:
                    await expect_rejection(AsyncMock(side_effect=error)())
                self.assertIs(raised.exception, error)

    async def test_successful_registration_fails_bad_pin_probe(self):
        with self.assertRaisesRegex(AssertionError, "unexpectedly initialized"):
            await expect_rejection(AsyncMock(return_value=[])())
