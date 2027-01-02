"""Starlette ASGI app backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def create_app(config_path: Path | None = None) -> Starlette:
    def _fail(exc: KnoloMcpError) -> JSONResponse:
        return JSONResponse({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}, status_code=503)
    def status(_req: Request) -> JSONResponse:
        try:
            with KnoloStdioClient(config_path) as c: return JSONResponse(c.status())
        except KnoloMcpError as exc: return _fail(exc)
    def search(req: Request) -> JSONResponse:
        q = req.query_params.get("q", "").strip()
        if not q: return JSONResponse({"error": "MISSING_QUERY"}, status_code=400)
        try:
            with KnoloStdioClient(config_path) as c: return JSONResponse(c.search(q, limit=int(req.query_params.get("limit", "5"))))
        except KnoloMcpError as exc: return _fail(exc)
    def verify(req: Request) -> JSONResponse:
        try:
            with KnoloStdioClient(config_path) as c: return JSONResponse(c.verify(req.query_params.get("imageId")))
        except KnoloMcpError as exc: return _fail(exc)
    return Starlette(routes=[Route("/knolo/status", status), Route("/knolo/search", search), Route("/knolo/verify", verify)])
