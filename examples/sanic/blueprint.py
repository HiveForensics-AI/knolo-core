"""Sanic Blueprint backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from sanic import Blueprint, response
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def create_knolo_blueprint(config_path: Path | None = None) -> Blueprint:
    bp = Blueprint("knolo", url_prefix="/knolo")
    def _fail(exc: KnoloMcpError):
        return response.json({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}, status=503)
    @bp.get("/status")
    async def status(_request):
        try:
            with KnoloStdioClient(config_path) as c: return response.json(c.status())
        except KnoloMcpError as exc: return _fail(exc)
    @bp.get("/search")
    async def search(request):
        q = (request.args.get("q") or "").strip()
        if not q: return response.json({"error": "MISSING_QUERY"}, status=400)
        try:
            with KnoloStdioClient(config_path) as c: return response.json(c.search(q, limit=int(request.args.get("limit", "5"))))
        except KnoloMcpError as exc: return _fail(exc)
    @bp.get("/verify")
    async def verify(request):
        try:
            with KnoloStdioClient(config_path) as c: return response.json(c.verify(request.args.get("imageId")))
        except KnoloMcpError as exc: return _fail(exc)
    return bp
