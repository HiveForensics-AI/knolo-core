"""Flask Blueprint backed by pinned Knolo Knowledge Images over stdio MCP."""
from __future__ import annotations
from pathlib import Path
from flask import Blueprint, jsonify, request
from mcp_stdio import KnoloMcpError, KnoloStdioClient

def create_knolo_blueprint(config_path: Path | None = None) -> Blueprint:
    bp = Blueprint("knolo", __name__, url_prefix="/knolo")
    def _fail(exc: KnoloMcpError):
        return jsonify({"error": exc.code or "KNOLO_UNAVAILABLE", "message": "Knolo verification failed closed."}), 503
    @bp.get("/status")
    def status():
        try:
            with KnoloStdioClient(config_path) as c: return jsonify(c.status())
        except KnoloMcpError as exc: return _fail(exc)
    @bp.get("/search")
    def search():
        q = request.args.get("q", "").strip()
        if not q: return jsonify({"error": "MISSING_QUERY"}), 400
        try:
            with KnoloStdioClient(config_path) as c: return jsonify(c.search(q, limit=int(request.args.get("limit", "5"))))
        except KnoloMcpError as exc: return _fail(exc)
    @bp.get("/verify")
    def verify():
        try:
            with KnoloStdioClient(config_path) as c: return jsonify(c.verify(request.args.get("imageId")))
        except KnoloMcpError as exc: return _fail(exc)
    return bp
