"""FastAPI service backed by pinned Knolo Knowledge Images over stdio MCP.

Each request runs against a pinned @knolo/mcp@0.2.6 stdio server configured via
KNOLO_MCP_CONFIG. Audit or pin failures return HTTP 503 without leaking chunk
text. Importing this module does not start a server or call any model.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query

from mcp_stdio import KnoloMcpError, KnoloStdioClient


def _handle_mcp_error(error: KnoloMcpError) -> HTTPException:
    code = error.code or "KNOLO_UNAVAILABLE"
    return HTTPException(
        status_code=503,
        detail={
            "error": code,
            "message": "Knolo verification failed closed.",
        },
    )


def create_app(config_path: Path | None = None) -> FastAPI:
    app = FastAPI(
        title="Knolo FastAPI Verified Retrieval Example",
        version="1.0.0",
    )

    @app.get("/knolo/status")
    def knolo_status() -> dict[str, Any]:
        try:
            with KnoloStdioClient(config_path) as client:
                return client.status()
        except KnoloMcpError as exc:
            raise _handle_mcp_error(exc) from exc

    @app.get("/knolo/search")
    def knolo_search(
        q: str = Query(..., min_length=1, max_length=512),
        limit: int = Query(5, ge=1, le=20),
        mount: str | None = Query(None),
    ) -> dict[str, Any]:
        try:
            with KnoloStdioClient(config_path) as client:
                return client.search(q, limit=limit, mount=mount)
        except KnoloMcpError as exc:
            raise _handle_mcp_error(exc) from exc

    @app.get("/knolo/verify")
    def knolo_verify(image_id: str | None = Query(None)) -> dict[str, Any]:
        try:
            with KnoloStdioClient(config_path) as client:
                return client.verify(image_id)
        except KnoloMcpError as exc:
            raise _handle_mcp_error(exc) from exc

    return app
