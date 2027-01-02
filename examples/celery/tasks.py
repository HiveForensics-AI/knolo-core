"""Celery task helpers backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from typing import Any
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def register_knolo_tasks(celery_app: Any, config_path: Path | None = None) -> dict[str, Any]:
    @celery_app.task(name="knolo.search")
    def knolo_search_task(query: str, limit: int = 5) -> dict[str, Any]:
        try:
            with KnoloStdioClient(config_path) as c: return c.search(query, limit=limit)
        except KnoloMcpError as exc:
            return {"ok": False, "error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}
    @celery_app.task(name="knolo.verify")
    def knolo_verify_task(image_id: str | None = None) -> dict[str, Any]:
        try:
            with KnoloStdioClient(config_path) as c: return c.verify(image_id)
        except KnoloMcpError as exc:
            return {"ok": False, "error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}
    return {"search": knolo_search_task, "verify": knolo_verify_task}
