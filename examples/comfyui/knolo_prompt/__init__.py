"""A local, receipt-backed style reference for ComfyUI text inputs."""

import json
import os
from pathlib import Path
import subprocess


class KnoloPrompt:
    CATEGORY = "conditioning/knolo"
    FUNCTION = "lookup"
    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("excerpt", "citation_json")
    DESCRIPTION = "Look up one unambiguous style excerpt and replay its Knolo receipt."

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"query": ("STRING", {"default": "paper lantern"})}}

    @classmethod
    def IS_CHANGED(cls, query):
        # Recheck the pin and policy and issue a fresh receipt on every queue.
        return float("nan")

    def lookup(self, query):
        if not isinstance(query, str) or not query.strip():
            raise ValueError("Enter a style query.")
        if not os.environ.get("KNOLO_COMFY_CONFIG"):
            raise RuntimeError("Set KNOLO_COMFY_CONFIG before starting ComfyUI.")

        # Neither an executable nor a file path is supplied by the workflow.
        bridge = Path(__file__).resolve().with_name("lookup.mjs")
        try:
            run = subprocess.run(
                ["node", str(bridge)],
                input=query.encode("utf-8"),
                capture_output=True,
                timeout=30,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except FileNotFoundError as exc:
            raise RuntimeError("Knolo needs Node.js 20+ on the ComfyUI PATH.") from exc
        except subprocess.TimeoutExpired as exc:
            raise RuntimeError("Knolo lookup timed out after 30 seconds.") from exc
        if run.returncode:
            raise RuntimeError("Knolo bridge failed. Check Node.js and the workspace build.")
        data = json.loads(run.stdout)
        if "error" in data:
            raise RuntimeError(data["error"])
        return data["excerpt"], json.dumps(data["citation"], ensure_ascii=False)


NODE_CLASS_MAPPINGS = {"KnoloPrompt": KnoloPrompt}
NODE_DISPLAY_NAME_MAPPINGS = {"KnoloPrompt": "Knolo · Prompt Excerpt"}
