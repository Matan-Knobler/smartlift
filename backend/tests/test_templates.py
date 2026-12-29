"""Ready made programs: every exercise exists, and each one can be saved as it is."""

from seed import load_library
from routers.templates import TEMPLATES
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


def test_every_day_done_twice_trains_every_big_muscle_twice():
    # What the screen promises about each template
    muscle_of = {exercise.name: exercise.primary_muscle for exercise in load_library()}
    for key, days in TEMPLATES.items():
        trained = {muscle_of[name] for items in days.values() for name, _, _ in items}
        assert {"chest", "middle back", "shoulders", "quadriceps", "hamstrings"} <= trained, key
