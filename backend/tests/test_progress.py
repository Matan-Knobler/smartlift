"""Progress in a plan: sets logged since it was saved, counted per exercise."""

from helpers import VALID_SET
from test_programs import dana, link_up, my_id, ron, send, yossi  # noqa: F401


def log_sets(person, how_many, exercise_id=1):
    person.post("/workouts")
    for _ in range(how_many):
        person.post("/sets", json={**VALID_SET, "exercise_id": exercise_id})


def test_coach_sees_how_many_sets_of_each_exercise_were_logged_since_the_plan(dana, yossi):
    link_up(yossi, dana)
    send(dana, yossi)
    log_sets(yossi, 2)
    [progress] = dana.get(f"/trainees/{my_id(yossi)}/programs/current/progress").json()
    assert progress["done"] == {"1": 2}


def test_sets_from_before_the_plan_are_not_counted(dana, yossi):
    link_up(yossi, dana)
    log_sets(yossi, 3)
    send(dana, yossi)
    [progress] = dana.get(f"/trainees/{my_id(yossi)}/programs/current/progress").json()
    assert progress["done"] == {}


def test_no_plan_means_an_empty_answer(dana, yossi):
    link_up(yossi, dana)
    assert dana.get(f"/trainees/{my_id(yossi)}/programs/current/progress").json() == []


def test_an_unlinked_coach_cannot_read_progress(dana, ron, yossi):
    link_up(yossi, dana)
    assert ron.get(f"/trainees/{my_id(yossi)}/programs/current/progress").status_code == 404


def test_trainee_sees_progress_in_both_plans_in_the_order_of_the_plans(dana, yossi):
    link_up(yossi, dana)
    yossi.post("/programs", json={"name": "Mine", "days": [{"name": "A", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8}]}]})
    send(dana, yossi)
    log_sets(yossi, 1)
    own, coach = yossi.get("/programs/progress").json()
    assert (own["done"], coach["done"]) == ({"1": 1}, {"1": 1})
    assert [p["program_id"] for p in (own, coach)] == [p["id"] for p in yossi.get("/programs/current").json()]


def test_a_coach_with_no_plan_of_their_own_has_no_progress(dana):
    assert dana.get("/programs/progress").json() == []
