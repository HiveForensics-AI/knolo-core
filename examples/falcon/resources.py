"""Falcon resources backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
import falcon
from mcp_stdio import KnoloMcpError, KnoloStdioClient

class KnoloSearchResource:
    def __init__(self, config_path: Path | None = None) -> None:
        self.config_path = config_path
    def on_get(self, req: falcon.Request, resp: falcon.Response) -> None:
        q = (req.get_param("q") or "").strip()
        if not q:
            resp.status = falcon.HTTP_400
            resp.media = {"error": "MISSING_QUERY"}
            return
        try:
            with KnoloStdioClient(self.config_path) as c:
                resp.media = c.search(q, limit=req.get_param_as_int("limit") or 5)
        except KnoloMcpError as exc:
            resp.status = falcon.HTTP_503
            resp.media = {"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}

class KnoloVerifyResource:
    def __init__(self, config_path: Path | None = None) -> None:
        self.config_path = config_path
    def on_get(self, req: falcon.Request, resp: falcon.Response) -> None:
        try:
            with KnoloStdioClient(self.config_path) as c:
                resp.media = c.verify(req.get_param("imageId"))
        except KnoloMcpError as exc:
            resp.status = falcon.HTTP_503
            resp.media = {"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}
