"""Tornado RequestHandlers backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
import tornado.web
from mcp_stdio import KnoloMcpError, KnoloStdioClient

class _BaseKnoloHandler(tornado.web.RequestHandler):
    def initialize(self, config_path: Path | None = None) -> None:
        self.config_path = config_path
    def fail_closed(self, exc: KnoloMcpError) -> None:
        self.set_status(503)
        self.write({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."})

class KnoloStatusHandler(_BaseKnoloHandler):
    def get(self) -> None:
        try:
            with KnoloStdioClient(self.config_path) as c: self.write(c.status())
        except KnoloMcpError as exc: self.fail_closed(exc)

class KnoloSearchHandler(_BaseKnoloHandler):
    def get(self) -> None:
        q = self.get_query_argument("q", "").strip()
        if not q:
            self.set_status(400)
            self.write({"error": "MISSING_QUERY"})
            return
        try:
            with KnoloStdioClient(self.config_path) as c: self.write(c.search(q, limit=int(self.get_query_argument("limit", "5"))))
        except KnoloMcpError as exc: self.fail_closed(exc)

class KnoloVerifyHandler(_BaseKnoloHandler):
    def get(self) -> None:
        try:
            with KnoloStdioClient(self.config_path) as c: self.write(c.verify(self.get_query_argument("imageId", None)))
        except KnoloMcpError as exc: self.fail_closed(exc)
