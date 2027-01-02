from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from knolo.__main__ import main

REPO = Path(__file__).resolve().parents[3]
PACK = Path(__file__).resolve().parent / "fixtures" / "simple.knolo"
KAR = REPO / "examples" / "kar"
DOSSIER = REPO / "examples" / "kar-v6" / "policy" / "dossier"


@pytest.fixture()
def image(tmp_path: Path) -> Path:
    fixture = REPO / "conformance" / "v5" / "migrated-v4-claims-agents.fixture.base64"
    path = tmp_path / "docs.v5"
    path.write_bytes(base64.b64decode(fixture.read_text(encoding="utf-8")))
    return path


@pytest.fixture()
def run(capsys):
    def call(*args: object) -> tuple[int, str, str]:
        code = main([str(arg) for arg in args])
        return code, *capsys.readouterr()

    return call


def test_inspect_and_verify_an_image(run, image: Path):
    code, out, _ = run("inspect", image)
    report = json.loads(out)
    assert code == 0
    assert (report["format"], report["objects"]) == ("v5-knowledge-image", 7)
    assert report["kinds"] == {"agents": 1, "chunk": 2, "claims": 1, "metadata": 1, "source": 2}

    code, out, _ = run("verify", image)
    assert code == 0
    assert json.loads(out)["verified"] is True
    assert json.loads(out)["stateRoot"] == report["stateRoot"]

    data = bytearray(image.read_bytes())
    data[-1] ^= 1
    image.write_bytes(data)
    code, out, err = run("verify", image)
    assert (code, out) == (1, "")
    assert err.startswith("knolo: ") and "digest mismatch" in err


def test_inspect_and_verify_a_pack(run):
    assert json.loads(run("inspect", PACK)[1])["stats"]["docs"] == 3
    assert json.loads(run("verify", PACK)[1]) == {"verified": True, "format": "v3", "blocks": 3, "terms": 4}


def test_query_answers_a_plain_question(run, image: Path):
    code, out, _ = run("query", "alpha beta", "--pack", PACK, "--k", 1, "--json")
    assert code == 0
    (hit,) = json.loads(out)["hits"]
    assert (hit["title"], hit["source"], hit["snippet"]) == ("Alpha Intro", "intro.md", "alpha beta")

    _, out, _ = run("query", "supports", "--pack", image, "--k", 3)
    assert re.match(r"[1-3] hit\(s\)\n\n1\. sha256-", out)
    assert "   snippet: Alpha supports beta.\n" in out

    code, _, err = run("query", "alpha", "--pack", PACK, "--k", 0)
    assert code == 1 and "top_k must be a positive integer" in err


def test_eql_query_prints_the_result_that_the_other_runtimes_verify(run, image: Path):
    expression = 'FROM source JOIN chunk ON meta.namespace = meta.namespace SEARCH "alpha beta" LIMIT 5'
    code, out, _ = run("query", expression, "--pack", image, "--json")
    payload = json.loads(out)
    assert code == 0
    assert payload["planRoot"] == "sha256-f9502cf0d99b850bcf96e25fe599359e04324760261a367e5a165eba3bf5f36b"
    assert payload["resultRoot"] == "sha256-bc4b863cf7e7da078127c1d48ee5c971438e3f11b24af1914ea3afc755fe0495"
    assert [hit["source"] for hit in payload["hits"]] == ["b.md", "a.md"]
    assert payload["queryResult"]["hits"] == [
        {key: hit[key] for key in ("objectId", "kind", "joinedObjectIds")} for hit in payload["hits"]
    ]

    code, _, err = run("query", "FROM chunk", "--pack", image, "--k", 3)
    assert code == 1 and "LIMIT" in err
    code, _, err = run("query", "FROM chunk LIMIT many", "--pack", image)
    assert code == 1 and err.startswith("knolo: V5 EQL LIMIT")


def test_export_prints_one_json_object_per_line(run, image: Path):
    _, out, _ = run("export", image)
    rows = [json.loads(line) for line in out.splitlines()]
    assert len(rows) == 7
    # The metadata object holds CBOR, which is not text.
    assert [row["kind"] for row in rows if row["text"] is None] == ["metadata"]

    _, out, _ = run("export", image, "--kind", "chunk")
    rows = [json.loads(line) for line in out.splitlines()]
    assert sorted((row["meta"]["docId"], row["text"]) for row in rows) == [
        ("a.md", "Alpha supports beta."),
        ("b.md", "Beta supports alpha."),
    ]

    _, out, _ = run("export", PACK)
    assert json.loads(out.splitlines()[0]) == {
        "blockId": 0,
        "heading": "Alpha Intro",
        "source": "intro.md",
        "namespace": "docs.alpha",
        "text": "alpha beta",
    }
    code, _, err = run("export", PACK, "--kind", "chunk")
    assert code == 1 and "V5" in err


def test_kar_verify_checks_a_result(run, tmp_path: Path):
    files = ["--image", KAR / "knowledge.knolo", "--graph", KAR / "knowledge.kar.json", "--plan", KAR / "plan.json"]
    question = (KAR / "query.txt").read_text(encoding="utf-8").strip()
    assert run("kar", "verify", *files, "--query", question, "--result", KAR / "result.json")[:2] == (0, "VERIFIED\n")

    result = json.loads((KAR / "result.json").read_text(encoding="utf-8"))
    result["status"] = "UNSATISFIED_EVIDENCE_REQUIREMENTS"
    changed = tmp_path / "result.json"
    changed.write_text(json.dumps(result), encoding="utf-8")
    code, out, _ = run("kar", "verify", *files, "--query", question, "--result", changed)
    assert code == 1
    assert out.startswith("KAR_")


def test_kar_dossier_verify_checks_a_directory(run, tmp_path: Path):
    assert run("kar", "dossier", "verify", DOSSIER)[:2] == (0, "VERIFIED\n")

    copy = shutil.copytree(DOSSIER, tmp_path / "dossier")
    with (copy / "evidence.md").open("a", encoding="utf-8") as file:
        file.write("One more line.\n")
    assert run("kar", "dossier", "verify", copy)[:2] == (1, "KAR_RESULT_MISMATCH\ndossier rendering mismatch\n")


def test_unreadable_files_are_named(run, tmp_path: Path):
    code, out, err = run("inspect", tmp_path / "missing.knolo")
    assert (code, out) == (1, "")
    assert "missing.knolo" in err

    truncated = REPO / "conformance" / "packs" / "corrupted" / "truncated.knolo"
    assert "is a V4 pack and could not be read" in run("inspect", truncated)[2]


def test_module_runs_and_stops_quietly_when_the_reader_does(image: Path):
    command = [sys.executable, "-m", "knolo", "export", image]
    env = {**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parents[1] / "src")}
    with subprocess.Popen(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
        process.stdout.close()
        assert process.stderr.read() == b""
    assert process.returncode == 0
