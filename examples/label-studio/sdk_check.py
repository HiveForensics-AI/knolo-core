"""Exercise Label Studio's real Choices control offline on synthetic tasks."""

import json
import subprocess
import tempfile
from copy import deepcopy
from pathlib import Path

from label_studio_sdk.label_interface import LabelInterface
from label_studio_sdk.label_interface.objects import AnnotationValue, TaskValue

HERE = Path(__file__).resolve().parent


def demo(*args):
    return subprocess.run(
        ["node", HERE / "demo.mjs", *args], check=True, stdout=subprocess.PIPE, encoding="utf-8"
    ).stdout


def check():
    ui = LabelInterface((HERE / "config.xml").read_text(encoding="utf-8"))
    ui.validate()
    control = ui.get_control("verdict")
    assert control.to_name == ["reply"] and not control.is_multiple_choice

    def review(choice, reviewer=1):
        value = AnnotationValue(completed_by=reviewer, result=[control.label(choice)])
        assert ui.validate_annotation(value.model_dump())
        return value

    with tempfile.TemporaryDirectory() as tmp:
        batch = Path(tmp) / "print desk"
        demo("prepare", batch)
        rows = json.loads((batch / "tasks.json").read_text(encoding="utf-8"))
        for row in rows:
            assert "annotations" not in row
            assert all(obj.value_name in row["data"] for obj in ui.objects)
            for prediction in row["predictions"]:
                assert ui.validate_prediction(prediction)
        invalid = deepcopy(rows[0]["predictions"][0])
        invalid["result"][0]["value"]["choices"] = ["Not a configured option"]
        assert not ui.validate_prediction(invalid)

        tasks = [TaskValue.model_validate(row) for row in rows]
        tasks[0].annotations = [review("Supported")]
        tasks[1].annotations = [review("Insufficient evidence")]
        tasks[2].annotations = [AnnotationValue(completed_by=1, result=[], was_cancelled=True)]
        tasks[3].annotations = [review("Insufficient evidence")]
        tasks[4].annotations = [review("Supported"), review("Contradicted", 2)]

        # Real exports can omit unlabelled tasks and reorder the rest.
        payload = [task.model_dump() for task in reversed(tasks[:5])]
        export = Path(tmp) / "synthetic.json"
        export.write_text(json.dumps(payload), encoding="utf-8")
        results = json.loads(demo("audit", batch, export))
        assert [row["status"] for row in results] == [
            "agreed",
            "overridden",
            "pending",
            "reviewed after abstention",
            "disputed",
            "pending",
        ]
        assert results[1]["verdict"] == "Insufficient evidence"
        assert results[4]["verdict"] is None
        print(
            "Label Studio SDK: 6 tasks, 3 valid predictions, invalid option rejected, 6 outcomes checked"
        )


if __name__ == "__main__":
    check()
