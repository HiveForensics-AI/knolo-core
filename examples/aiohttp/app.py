"""aiohttp web app backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from aiohttp import web
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def create_app(config_path: Path | None = None) -> web.Application:
    app = web.Application()
    def _fail(exc: KnoloMcpError) -> web.Response:
        return web.json_response({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}, status=503)
    async def status(_req: web.Request) -> web.Response:
        try:
            with KnoloStdioClient(config_path) as c: return web.json_response(c.status())
        except KnoloMcpError as exc: return _fail(exc)
    async def search(req: web.Request) -> web.Response:
        q = req.query.get("q", "").strip()
        if not q: return web.json_response({"error": "MISSING_QUERY"}, status=400)
        try:
            with KnoloStdioClient(config_path) as c: return web.json_response(c.search(q, limit=int(req.query.get("limit", "5"))))
        except KnoloMcpError as exc: return _fail(exc)
    async def verify(req: web.Request) -> web.Response:
        try:
            with KnoloStdioClient(config_path) as c: return web.json_response(c.verify(req.query.get("imageId")))
        except KnoloMcpError as exc: return _fail(exc)
    app.add_routes([web.get("/knolo/status", status), web.get("/knolo/search", search), web.get("/knolo/verify", verify)])
    return app
