"""Ready made programs: every exercise exists, and each one can be saved as it is."""

from templates import TEMPLATES
from test_programs import browser, dana, yossi  # noqa: F401


def test_every_template_can_be_saved_as_a_program(yossi):
    answer = yossi.get("/programs/templates")
    assert answer.status_code == 200
    assert [template["key"] for template in answer.json()] == list(TEMPLATES)
    for template in answer.json():
        days = [{"name": day["key"], "exercises": day["exercises"]} for day in template["days"]]
        assert yossi.post("/programs", json={"name": template["key"], "days": days}).status_code == 201


def test_templates_need_a_login(client):
    assert client.get("/programs/templates").status_code == 401
