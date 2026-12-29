"""Let an LLM choose a search hit without copying paths, roots or byte offsets."""

import asyncio
import json
import os
import secrets
import subprocess
from pathlib import Path

import llm


@llm.hookimpl
def register_tools(register):
    register(Knolo)


class Knolo(llm.Toolbox):
    """Search local Knolo images and read selected evidence by reference."""

    def __init__(self, image_id: str | None = None):
        if image_id is not None and (
            not isinstance(image_id, str) or not image_id.strip()
        ):
            raise ValueError("Pass a nonempty Knolo image ID or omit it.")
        self._image_id = image_id
        self._bridge = Path(os.environ.get("KNOLO_LLM_BRIDGE", ""))
        self._mounts = Path(os.environ.get("KNOLO_MCP_CONFIG", ""))
        self._hits = {}

    def _call(self, request):
        if not self._bridge.is_absolute() or not self._mounts.is_absolute():
            return {
                "error": "Set absolute KNOLO_LLM_BRIDGE and KNOLO_MCP_CONFIG paths."
            }
        try:
            proc = subprocess.run(
                ["node", str(self._bridge), str(self._mounts)],
                input=json.dumps(request),
                encoding="utf-8",
                capture_output=True,
                check=True,
                timeout=30,
            )
            return json.loads(proc.stdout)
        except (OSError, subprocess.SubprocessError, ValueError):
            # Local stderr can name files or include diagnostics meant for the operator.
            return {"error": "Knolo bridge unavailable. Check the local installation."}

    async def search(self, query: str) -> dict:
        """Search once. Choose the requested imageId and pass its full ref to Knolo_read."""
        if not isinstance(query, str) or not query.strip():
            return {"error": "Use a nonempty search phrase."}
        result = await asyncio.to_thread(
            self._call, {"action": "search", "query": query, "imageId": self._image_id}
        )
        if "error" in result:
            return result

        choices = []
        for hit in result["hits"]:
            # Show the source in LLM's approval prompt. Never parse a ref as input.
            image = hit["imageId"]
            ref = f"{image}:{secrets.token_hex(3)}"
            while ref in self._hits:
                ref = f"{image}:{secrets.token_hex(3)}"
            self._hits[ref] = hit
            choices.append({"imageId": image, "ref": ref, "match": hit["match"]})
        if choices:
            return {
                "hits": choices,
                "next": "Call Knolo_read with the selected ref to get the text and receipt.",
            }
        return {"hits": []}

    async def read(self, ref: str) -> dict:
        """Read the ref starting with the requested imageId. Cite imageId and receiptId."""
        if not isinstance(ref, str) or ref not in self._hits:
            return {"error": "Unknown reference. Run Knolo_search in this session."}
        return await asyncio.to_thread(
            self._call, {"action": "read", "hit": self._hits[ref]}
        )
