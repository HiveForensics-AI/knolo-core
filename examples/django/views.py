"""Django views backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from django.http import HttpRequest, JsonResponse
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def _fail(exc: KnoloMcpError) -> JsonResponse:
    return JsonResponse({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}, status=503)

def knolo_status(_request: HttpRequest, config_path: Path | None = None) -> JsonResponse:
    try:
        with KnoloStdioClient(config_path) as c: return JsonResponse(c.status())
    except KnoloMcpError as exc: return _fail(exc)

def knolo_search(request: HttpRequest, config_path: Path | None = None) -> JsonResponse:
    q = request.GET.get("q", "").strip()
    if not q: return JsonResponse({"error": "MISSING_QUERY"}, status=400)
    try:
        with KnoloStdioClient(config_path) as c: return JsonResponse(c.search(q, limit=int(request.GET.get("limit", "5"))))
    except KnoloMcpError as exc: return _fail(exc)

def knolo_verify(request: HttpRequest, config_path: Path | None = None) -> JsonResponse:
    try:
        with KnoloStdioClient(config_path) as c: return JsonResponse(c.verify(request.GET.get("imageId")))
    except KnoloMcpError as exc: return _fail(exc)
