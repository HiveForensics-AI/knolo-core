"""Bottle app backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from bottle import Bottle, HTTPResponse, request
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def create_app(config_path: Path | None = None) -> Bottle:
    app = Bottle()
    def _fail(exc: KnoloMcpError) -> HTTPResponse:
        return HTTPResponse(status=503, body={"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."})
    @app.get("/knolo/status")
    def status():
        try:
            with KnoloStdioClient(config_path) as c: return c.status()
        except KnoloMcpError as exc: return _fail(exc)
    @app.get("/knolo/search")
    def search():
        q = (request.query.get("q") or "").strip()
        if not q: return HTTPResponse(status=400, body={"error": "MISSING_QUERY"})
        try:
            with KnoloStdioClient(config_path) as c: return c.search(q, limit=int(request.query.get("limit", "5")))
        except KnoloMcpError as exc: return _fail(exc)
    @app.get("/knolo/verify")
    def verify():
        try:
            with KnoloStdioClient(config_path) as c: return c.verify(request.query.get("imageId") or None)
        except KnoloMcpError as exc: return _fail(exc)
    return app
