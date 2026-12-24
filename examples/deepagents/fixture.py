"""Build the two tiny, reviewed examples with the published Knolo tools."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

SOURCE = Path(__file__).resolve().parent / "skills" / "settling" / "SKILL.md"


def reviewed(version: str) -> str:
    body = SOURCE.read_text(encoding="utf-8")
    if version == "A":
        return body
    if version == "B":
        return body.replace("first reading for", "first two readings for")
    raise ValueError("unknown edition")


def run_env(home: Path) -> dict[str, str]:
    names = [
        "HOME",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
        "XDG_CACHE_HOME",
        "XDG_CONFIG_HOME",
        "TMPDIR",
        "TEMP",
        "TMP",
    ]
    env = dict.fromkeys(names, str(home))
    env.update(NO_COLOR="1", TZ="UTC")
    if os.name == "nt":
        env["SystemRoot"] = os.environ["SystemRoot"]
    return env


@dataclass(frozen=True)
class Tools:
    home: Path
    modules: Path

    @property
    def node(self) -> str:
        path = shutil.which("node")
        if not path:
            raise RuntimeError("install Node.js 22.15+")
        return path

    def binary(self, name: str) -> str:
        script = "knolo" if name == "cli" else f"knolo-{name}"
        return str((self.modules / "@knolo" / name / "bin" / f"{script}.mjs").resolve(strict=True))

    def run(self, module: str, *args: str | Path) -> str:
        options = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
        result = subprocess.run(
            [self.node, self.binary(module), *args],
            check=True,
            timeout=35,
            cwd=self.home,
            env=run_env(self.home),
            stdout=subprocess.PIPE,
            encoding="utf-8",
            **options,
        )
        return result.stdout

    def build(self, edition: str) -> dict:
        source = self.home / "skills"
        (source / "settling").mkdir(parents=True)
        (source / "settling" / "SKILL.md").write_text(
            reviewed(edition), encoding="utf-8", newline="\n"
        )
        config = self.home / "box.json"
        output = self.home / "build"
        scopes = {k: {"roots": []} for k in ["files", "transcripts", "memory"]}
        scopes["skills"] = {"roots": [str(source)]}
        config.write_text(
            json.dumps(dict(version=1, agentId="fixture", output=str(output), scopes=scopes)),
            encoding="utf-8",
        )
        self.run("box", "build", "--config", config)
        out = self.home / "export"
        out.mkdir()
        self.run("box", "export", "--config", config, "--out", out, "--license", "Apache-2.0")
        return json.loads((output / "pins.json").read_bytes())["scopes"]["skills"]

    @property
    def pack(self) -> Path:
        return self.home / "export" / "skills.v5"

    def mount(self, sha: str) -> Path:
        folder = self.home / "audit"
        folder.mkdir()
        config = self.home / "mount.json"
        self.run(
            "cli",
            "mount",
            "add",
            "sha256:" + sha,
            "--path",
            self.pack,
            "--policy",
            self.home / "build" / "policy.json",
            "--config",
            config,
            "--id",
            "skills",
            "--agent",
            "receiver",
            "--audit-dir",
            folder,
        )
        return config
