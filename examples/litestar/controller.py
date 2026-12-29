"""Litestar controller backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from typing import Any
from litestar import Controller, get
from litestar.exceptions import ServiceUnavailableException
from mcp_stdio import KnoloMcpError, KnoloStdioClient

class KnoloController(Controller):
    path = "/knolo"
    @get("/status")
    def status(self) -> dict[str, Any]:
        try:
            with KnoloStdioClient() as c: return c.status()
        except KnoloMcpError as exc:
            raise ServiceUnavailableException(detail={"error": exc.code or "KNOLO_UNAVAILABLE"}) from exc
    @get("/search")
    def search(self, q: str, limit: int = 5) -> dict[str, Any]:
        try:
            with KnoloStdioClient() as c: return c.search(q, limit=limit)
        except KnoloMcpError as exc:
            raise ServiceUnavailableException(detail={"error": exc.code or "KNOLO_UNAVAILABLE"}) from exc
    @get("/verify")
    def verify(self, image_id: str | None = None) -> dict[str, Any]:
        try:
            with KnoloStdioClient() as c: return c.verify(image_id)
        except KnoloMcpError as exc:
            raise ServiceUnavailableException(detail={"error": exc.code or "KNOLO_UNAVAILABLE"}) from exc
