"""Training programs: the rules the database keeps, then the endpoints."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine, select

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from database import get_session
from helpers import VALID_PROGRAM, count_queries, log_in
from models import Program, ProgramDay, ProgramExercise, User

NOW = datetime(2026, 12, 14, tzinfo=timezone.utc)
DANA, RON, YOSSI = 1, 2, 3


@pytest.fixture
def session():
    """A fresh in-memory database with two coaches (Dana, Ron) and a trainee (Yossi)."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for user_id, role in [(DANA, "coach"), (RON, "coach"), (YOSSI, "trainee")]:
            session.add(User(id=user_id, email=f"{user_id}@example.com", hashed_password="x", role=role))
        session.commit()
        yield session


def program(coach_id, replaced_at=None):
    return Program(trainee_id=YOSSI, coach_id=coach_id, name="Push", created_at=NOW, replaced_at=replaced_at)


def test_a_coach_cannot_have_two_current_programs_for_one_trainee(session):
    session.add(program(DANA))
    session.commit()
    session.add(program(DANA))
    with pytest.raises(IntegrityError):
        session.commit()


def test_a_trainee_cannot_have_two_current_programs_of_their_own(session):
    # Two empty coaches are never equal in an index, so this needs the second index
    session.add(program(None))
    session.commit()
    session.add(program(None))
    with pytest.raises(IntegrityError):
        session.commit()


def test_a_replaced_program_can_sit_next_to_the_new_one(session):
    session.add(program(DANA, replaced_at=NOW))
    session.add(program(DANA))
    session.add(program(None, replaced_at=NOW))
    session.add(program(None))
    session.commit()


def test_own_program_and_programs_from_two_coaches_can_all_be_current(session):
    session.add(program(None))
    session.add(program(DANA))
    session.add(program(RON))
    session.commit()


def test_database_refuses_an_exercise_that_does_not_exist(session):
    session.add(program(DANA))
    session.add(ProgramDay(program_id=1, position=0, name="Chest"))
    session.commit()
    session.add(ProgramExercise(day_id=1, position=0, exercise_id=999, sets=3, reps=8))
    with pytest.raises(IntegrityError):
        session.commit()


# From here on: the endpoints, with a separate logged-in browser for each person


def browser(client, email, role="trainee"):
    person = TestClient(client.app)
    log_in(person, email, role=role)
    return person


@pytest.fixture
def dana(client):
    return browser(client, "dana@example.com", role="coach")


@pytest.fixture
def ron(client):
    return browser(client, "ron@example.com", role="coach")


@pytest.fixture
def yossi(client):
    return browser(client, "yossi@example.com")


def my_id(person) -> int:
    return person.get("/me").json()["id"]


def link_up(trainee, coach) -> int:
    """A request that the coach accepted. Returns the link's id."""
    code = coach.post("/coach-code").json()["coach_code"]
    link_id = trainee.post("/coach-links", json={"code": code}).json()["id"]
    coach.post(f"/coach-links/{link_id}/accept")
    return link_id


def send(coach, trainee, **changes):
    return coach.post(f"/trainees/{my_id(trainee)}/programs", json={**VALID_PROGRAM, **changes})


def names(trainee) -> list[str]:
    return [program["name"] for program in trainee.get("/programs/current").json()]


def rows_in_database(client):
    """Every program row, including the replaced ones, which no endpoint shows."""
    database_session = next(client.app.dependency_overrides[get_session]())
    return database_session.exec(select(Program)).all()


def test_coach_sends_a_program_and_the_trainee_sees_it(dana, yossi):
    link_up(yossi, dana)
    answer = send(dana, yossi, name="Push day plan")
    assert answer.status_code == 201
    [seen] = yossi.get("/programs/current").json()
    assert seen["name"] == "Push day plan"
    assert seen["by_coach"] is True
    assert seen["days"] == [
        {"name": "Chest", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8, "weight_kg": None, "note": None, "blocked_by": [], "swap_exercise_id": None}]}
    ]
    # The coach does not learn anything the trainee's list did not already say
    assert "coach_id" not in seen


def test_days_and_exercises_keep_their_order(dana, yossi):
    link_up(yossi, dana)
    days = [
        {"name": f"Day {n}", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8 + i} for i in range(3)]}
        for n in range(3)
    ]
    send(dana, yossi, days=days)
    [seen] = yossi.get("/programs/current").json()
    assert [day["name"] for day in seen["days"]] == ["Day 0", "Day 1", "Day 2"]
    assert [item["reps"] for item in seen["days"][1]["exercises"]] == [8, 9, 10]


def test_the_coach_reads_back_what_they_sent(dana, yossi):
    link_up(yossi, dana)
    path = f"/trainees/{my_id(yossi)}/programs/current"
    assert dana.get(path).json() is None
    send(dana, yossi)
    assert dana.get(path).json()["name"] == "Push"


def test_a_new_program_replaces_the_old_one_and_the_old_one_stays_in_the_database(client, dana, yossi):
    link_up(yossi, dana)
    send(dana, yossi, name="First")
    send(dana, yossi, name="Second")
    assert names(yossi) == ["Second"]
    assert sorted((p.name, p.replaced_at is None) for p in rows_in_database(client)) == [
        ("First", False),
        ("Second", True),
    ]


def test_trainee_builds_their_own_program(yossi):
    assert yossi.post("/programs", json={**VALID_PROGRAM, "name": "Mine"}).status_code == 201
    [seen] = yossi.get("/programs/current").json()
    assert (seen["name"], seen["by_coach"]) == ("Mine", False)


def test_own_program_and_the_coachs_program_are_both_shown_and_do_not_replace_each_other(dana, yossi):
    link_up(yossi, dana)
    yossi.post("/programs", json={**VALID_PROGRAM, "name": "Mine"})
    send(dana, yossi, name="Dana's")
    assert names(yossi) == ["Mine", "Dana's"]
    yossi.post("/programs", json={**VALID_PROGRAM, "name": "Mine again"})
    assert names(yossi) == ["Dana's", "Mine again"]


def test_after_disconnecting_the_coachs_program_is_gone_and_their_own_stays(client, dana, yossi):
    link_id = link_up(yossi, dana)
    yossi.post("/programs", json={**VALID_PROGRAM, "name": "Mine"})
    send(dana, yossi, name="Dana's")
    yossi.delete(f"/coach-links/{link_id}")
    assert names(yossi) == ["Mine"]
    # Nothing was deleted: the rows are only not handed out
    assert len(rows_in_database(client)) == 2


def test_the_coachs_program_comes_back_when_the_same_coach_links_again(dana, yossi):
    link_id = link_up(yossi, dana)
    send(dana, yossi, name="Dana's")
    yossi.delete(f"/coach-links/{link_id}")
    link_up(yossi, dana)
    assert names(yossi) == ["Dana's"]


def test_a_program_from_the_old_coach_is_not_shown_under_the_new_one(dana, ron, yossi):
    link_id = link_up(yossi, dana)
    send(dana, yossi, name="Dana's")
    yossi.delete(f"/coach-links/{link_id}")
    link_up(yossi, ron)
    assert names(yossi) == []
    send(ron, yossi, name="Ron's")
    assert names(yossi) == ["Ron's"]


def test_a_waiting_request_shows_no_program(dana, yossi):
    code = dana.post("/coach-code").json()["coach_code"]
    yossi.post("/coach-links", json={"code": code})
    assert names(yossi) == []


def test_unknown_exercise_is_refused_and_the_old_program_stays(dana, yossi):
    link_up(yossi, dana)
    send(dana, yossi, name="Good")
    bad_days = [{"name": "Chest", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8},
                                                {"exercise_id": 999999, "sets": 3, "reps": 8}]}]
    assert send(dana, yossi, name="Bad", days=bad_days).status_code == 422
    assert names(yossi) == ["Good"]


def test_the_same_exercise_twice_in_a_plan_is_fine(dana, yossi):
    link_up(yossi, dana)
    days = [{"name": "Chest", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8}] * 2}]
    assert send(dana, yossi, days=days).status_code == 201


EXERCISE = {"exercise_id": 1, "sets": 3, "reps": 8}


@pytest.mark.parametrize("change", [
    {"name": ""},
    {"name": "   "},
    {"name": "a" * 31},
    {"name": "bad\x00name"},
    {"days": []},
    {"days": [{"name": "Day", "exercises": [EXERCISE]}] * 8},
    {"days": [{"name": "Day", "exercises": []}]},
    {"days": [{"name": "Day", "exercises": [EXERCISE] * 11}]},
    {"days": [{"name": "a" * 26, "exercises": [EXERCISE]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "sets": 9}]}]},
    {"days": [{"name": "", "exercises": [EXERCISE]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "sets": 0}]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "reps": 0}]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "weight_kg": -1}]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "note": "x" * 201}]}]},
    {"days": [{"name": "Day", "exercises": [{**EXERCISE, "exercise_id": "1"}]}]},
    {"coach_id": 5},
])
def test_a_badly_shaped_program_is_refused(dana, yossi, change):
    link_up(yossi, dana)
    assert send(dana, yossi, **change).status_code == 422


def test_the_largest_allowed_program_is_accepted(dana, yossi):
    link_up(yossi, dana)
    days = [{"name": f"Day {n}", "exercises": [EXERCISE] * 10} for n in range(7)]
    assert send(dana, yossi, days=days).status_code == 201
    [seen] = yossi.get("/programs/current").json()
    assert sum(len(day["exercises"]) for day in seen["days"]) == 70


def test_each_role_has_its_own_side(dana, yossi):
    link_up(yossi, dana)
    # A trainee cannot send a program to someone
    assert send(yossi, yossi).status_code == 404


def test_a_coach_has_a_program_of_their_own_that_stays_private(dana, yossi):
    link_up(yossi, dana)
    assert dana.post("/programs", json=VALID_PROGRAM).status_code == 201
    [own] = dana.get("/programs/current").json()
    assert own["by_coach"] is False
    assert [row["program_id"] for row in dana.get("/programs/progress").json()] == [own["id"]]
    # The linked trainee does not get the coach's own plan
    assert yossi.get("/programs/current").json() == []


@pytest.mark.parametrize("method, path", [
    ("POST", "/trainees/{id}/programs"),
    ("GET", "/trainees/{id}/programs/current"),
])
def test_a_coach_gets_404_for_a_trainee_they_are_not_linked_to(dana, yossi, method, path):
    # dana and yossi have no link, so dana must not even learn that yossi exists
    answer = dana.request(
        method,
        path.format(id=my_id(yossi)),
        json=VALID_PROGRAM if method == "POST" else None,
    )
    assert answer.status_code == 404


@pytest.mark.parametrize("method, path", [
    ("POST", "/programs"),
    ("GET", "/programs/current"),
])
def test_programs_need_login(client, method, path):
    assert client.request(method, path, json=VALID_PROGRAM if method == "POST" else None).status_code == 401


def test_two_sends_at_the_same_moment_end_as_a_409(dana, yossi, monkeypatch):
    link_up(yossi, dana)

    def refuse(self, *args, **kwargs):
        raise IntegrityError("insert", {}, Exception("the index refused it"))

    # What the database does at the save for the second of two requests that arrive together
    monkeypatch.setattr(Session, "commit", refuse)
    assert send(dana, yossi).status_code == 409


def test_reading_programs_sends_the_same_queries_for_one_day_or_seven(yossi):
    yossi.post("/programs", json=VALID_PROGRAM)
    few = count_queries(yossi, "/programs/current")
    days = [{"name": f"Day {n}", "exercises": [EXERCISE] * 10} for n in range(7)]
    yossi.post("/programs", json={**VALID_PROGRAM, "days": days})
    assert count_queries(yossi, "/programs/current") == few
