"""Links between coaches and trainees: the rules the database keeps, then the endpoints."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from routers import coaching
from routers import workouts
from helpers import VALID_PROGRAM, VALID_SET, count_queries, log_in
from models import CoachLink, Exercise, User, Workout, WorkoutSet

NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)
DANA, RON, YOSSI, NOA = 1, 2, 3, 4


@pytest.fixture
def session():
    """A fresh in-memory database with two coaches (Dana, Ron) and two trainees (Yossi, Noa)."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for user_id, role in [(DANA, "coach"), (RON, "coach"), (YOSSI, "trainee"), (NOA, "trainee")]:
            session.add(User(id=user_id, email=f"{user_id}@example.com", hashed_password="x", role=role))
        session.commit()
        yield session


def test_trainee_cannot_have_two_open_links(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW))
    session.commit()
    session.add(CoachLink(coach_id=RON, trainee_id=YOSSI, created_at=NOW))
    with pytest.raises(IntegrityError):
        session.commit()


def test_trainee_can_come_back_after_the_link_ended(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW, ended_at=NOW))
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW))
    session.commit()


def test_coach_can_have_many_trainees(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW))
    session.add(CoachLink(coach_id=DANA, trainee_id=NOA, created_at=NOW, accepted_at=NOW))
    session.commit()


def test_two_coaches_cannot_share_a_code(session):
    session.get(User, DANA).coach_code = "K7M4PX2R"
    session.get(User, RON).coach_code = "K7M4PX2R"
    with pytest.raises(IntegrityError):
        session.commit()


# From here on: the endpoints, with a separate logged-in browser for each person


@pytest.fixture
def dana(client):
    browser = TestClient(client.app)
    log_in(browser, "dana@example.com", role="coach")
    return browser


@pytest.fixture
def ron(client):
    browser = TestClient(client.app)
    log_in(browser, "ron@example.com", role="coach")
    return browser


@pytest.fixture
def yossi(client):
    browser = TestClient(client.app)
    log_in(browser, "yossi@example.com")
    return browser


def new_code(coach) -> str:
    return coach.post("/coach-code").json()["coach_code"]


def request_link(trainee, coach) -> int:
    """The trainee asks the coach. Returns the link's id."""
    return trainee.post("/coach-links", json={"code": new_code(coach)}).json()["id"]


def test_request_accept_and_disconnect(dana, yossi):
    link_id = request_link(yossi, dana)
    # Each side sees the other's email, and the request is still waiting
    assert [(link["email"], link["accepted_at"]) for link in dana.get("/coach-links").json()] == [("yossi@example.com", None)]
    assert yossi.get("/coach-links").json()[0]["email"] == "dana@example.com"

    assert dana.post(f"/coach-links/{link_id}/accept").status_code == 204
    assert yossi.get("/coach-links").json()[0]["accepted_at"] is not None

    assert yossi.delete(f"/coach-links/{link_id}").status_code == 204
    assert dana.get("/coach-links").json() == []
    assert yossi.get("/coach-links").json() == []


def test_code_works_the_way_people_type_it(dana, yossi):
    code = new_code(dana)
    typed = f"{code[:4]}-{code[4:]}".lower()
    assert yossi.get(f"/coaches/{typed}").json() == {"email": "dana@example.com"}


def test_code_with_a_nul_character_is_refused(dana, yossi):
    """PostgreSQL text can't hold the NUL character (code 0), so a code with one is a 422,
    not a database error."""
    new_code(dana)
    assert yossi.get("/coaches/AB%00CD").status_code == 422
    assert yossi.post("/coach-links", json={"code": "AB\u0000CD"}).status_code == 422


def test_replacing_the_code_stops_the_old_one_but_keeps_trainees(dana, yossi):
    old_code = new_code(dana)
    yossi.post("/coach-links", json={"code": old_code})
    assert new_code(dana) != old_code
    assert yossi.get(f"/coaches/{old_code}").status_code == 404
    assert len(dana.get("/coach-links").json()) == 1


def test_second_open_request_is_refused_until_the_first_ends(dana, ron, yossi):
    link_id = request_link(yossi, dana)
    ron_code = new_code(ron)
    assert yossi.post("/coach-links", json={"code": ron_code}).status_code == 409
    yossi.delete(f"/coach-links/{link_id}")
    assert yossi.post("/coach-links", json={"code": ron_code}).status_code == 201


def test_another_coach_cannot_touch_the_link(dana, ron, yossi):
    link_id = request_link(yossi, dana)
    assert ron.post(f"/coach-links/{link_id}/accept").status_code == 404
    assert ron.delete(f"/coach-links/{link_id}").status_code == 404
    assert ron.get("/coach-links").json() == []


def test_trainee_cannot_accept_their_own_request(dana, yossi):
    link_id = request_link(yossi, dana)
    assert yossi.post(f"/coach-links/{link_id}/accept").status_code == 403
    assert yossi.get("/coach-links").json()[0]["accepted_at"] is None


def test_ended_link_cannot_be_accepted(dana, yossi):
    link_id = request_link(yossi, dana)
    yossi.delete(f"/coach-links/{link_id}")
    assert dana.post(f"/coach-links/{link_id}/accept").status_code == 404


def test_each_role_has_its_own_side(dana, ron, yossi):
    assert yossi.post("/coach-code").status_code == 403
    assert ron.get(f"/coaches/{new_code(dana)}").status_code == 403
    assert ron.post("/coach-links", json={"code": new_code(dana)}).status_code == 403


def test_unknown_code(yossi):
    assert yossi.get("/coaches/AAAAAAAA").status_code == 404
    assert yossi.post("/coach-links", json={"code": "AAAAAAAA"}).status_code == 404


@pytest.mark.parametrize("method, path", [
    ("POST", "/coach-code"),
    ("GET", "/coaches/AAAAAAAA"),
    ("POST", "/coach-links"),
    ("GET", "/coach-links"),
    ("POST", "/coach-links/1/accept"),
    ("DELETE", "/coach-links/1"),
])
def test_coaching_needs_login(client, method, path):
    assert client.request(method, path, json={"code": "AAAAAAAA"}).status_code == 401


def test_listing_links_sends_the_same_queries_for_one_trainee_or_many(client, dana, yossi):
    request_link(yossi, dana)
    with_one = count_queries(dana, "/coach-links")
    code = new_code(dana)
    for number in range(5):
        trainee = TestClient(client.app)
        log_in(trainee, f"trainee{number}@example.com")
        trainee.post("/coach-links", json={"code": code})
    assert len(dana.get("/coach-links").json()) == 6
    assert count_queries(dana, "/coach-links") == with_one


# What a coach sees of a trainee

SINCE = "2000-01-01T00:00:00Z"


@pytest.fixture
def noa(client):
    browser = TestClient(client.app)
    log_in(browser, "noa@example.com")
    return browser


def my_id(person) -> int:
    return person.get("/me").json()["id"]


def link_up(trainee, coach) -> int:
    """A request that the coach accepted. Returns the link's id."""
    link_id = request_link(trainee, coach)
    coach.post(f"/coach-links/{link_id}/accept")
    return link_id


def train(trainee) -> int:
    """One set in a running workout. Returns the workout's id."""
    return trainee.post("/sets", json=VALID_SET).json()["workout_id"]


# Every address under /trainees. The test below fails if one is missing here, and every
# address here is tried in each situation where the coach must not get in
TRAINEE_ADDRESSES = [
    ("GET", "/trainees/{trainee_id}/workouts"),
    ("GET", "/trainees/{trainee_id}/goals"),
    ("GET", "/trainees/{trainee_id}/workouts/{workout_id}"),
    ("POST", "/trainees/{trainee_id}/programs"),
    ("GET", "/trainees/{trainee_id}/programs/current"),
    ("GET", "/trainees/{trainee_id}/programs/injury-marks"),
    ("GET", "/trainees/{trainee_id}/pain"),
    ("GET", "/trainees/{trainee_id}/exercises/{exercise_id}/alternatives"),
    ("GET", "/trainees/{trainee_id}/exercises/{exercise_id}/progress"),
    ("GET", "/trainees/{trainee_id}/progress"),
    ("POST", "/trainees/{trainee_id}/notes"),
    ("GET", "/trainees/{trainee_id}/notes"),
    ("DELETE", "/trainees/{trainee_id}/notes/{note_id}"),
]

# What each POST address is sent. A refusal comes before the body is read, so only "accepted" needs it right
POST_BODIES = {
    "/trainees/{trainee_id}/programs": VALID_PROGRAM,
    "/trainees/{trainee_id}/notes": {"text": "Keep your back straight"},
}


def test_every_trainee_address_is_in_the_list(client):
    paths = client.app.openapi()["paths"]
    real = [(method.upper(), path) for path in paths if path.startswith("/trainees") for method in paths[path]]
    assert sorted(real) == sorted(TRAINEE_ADDRESSES)


@pytest.mark.parametrize("method, address", TRAINEE_ADDRESSES)
@pytest.mark.parametrize("situation, status", [
    ("accepted", "ok"),
    ("no link", 404),
    ("waiting", 404),
    ("declined", 404),
    ("disconnected", 404),
    ("linked to another coach", 404),
    ("linked to another trainee", 404),
    ("the trainee themself", 404),
    ("not logged in", 401),
])
def test_who_gets_in(client, dana, ron, yossi, noa, method, address, situation, status):
    # A real note to delete: Dana wrote it, then the link ended, so each situation starts clean
    note_id = 1
    if method == "DELETE":
        link_id = link_up(yossi, dana)
        note_id = dana.post(f"/trainees/{my_id(yossi)}/notes", json={"text": "old"}).json()["id"]
        yossi.delete(f"/coach-links/{link_id}")
    path = address.format(trainee_id=my_id(yossi), workout_id=train(yossi), note_id=note_id, exercise_id=1)
    visitor = dana
    if situation == "accepted":
        link_id = link_up(yossi, dana)
        # The goals are shown only when the trainee shares them too
        yossi.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True})
    elif situation == "waiting":
        request_link(yossi, dana)
    elif situation == "declined":
        dana.delete(f"/coach-links/{request_link(yossi, dana)}")
    elif situation == "disconnected":
        yossi.delete(f"/coach-links/{link_up(yossi, dana)}")
    elif situation == "linked to another coach":
        link_up(yossi, ron)
    elif situation == "linked to another trainee":
        link_up(noa, dana)
    elif situation == "the trainee themself":
        visitor = yossi
    elif situation == "not logged in":
        visitor = client
    if status == "ok":
        # A POST that works answers 201, a GET 200
        status = {"POST": 201, "DELETE": 204}.get(method, 200)
    # The body is only used by the POST. A refusal comes before it is read, so it is the same for every situation
    answer = visitor.request(method, path, params={"since": SINCE}, json=POST_BODIES.get(address) if method == "POST" else None)
    assert answer.status_code == status


def test_coach_sees_the_workout_and_its_sets(dana, yossi):
    link_up(yossi, dana)
    workout_id = train(yossi)
    train(yossi)
    yossi.patch(f"/workouts/{workout_id}", json={"readiness": "tired"})
    address = f"/trainees/{my_id(yossi)}/workouts"
    [workout] = dana.get(address, params={"since": SINCE}).json()
    # VALID_SET is 80 kg for 5 reps, done twice
    assert (workout["set_count"], workout["volume_kg"], workout["readiness"]) == (2, 800, "tired")
    sets = dana.get(f"{address}/{workout_id}").json()["sets"]
    assert len(sets) == 2
    # Nothing internal, such as client_id
    assert set(sets[0]) == {"id", "exercise_id", "weight_kg", "reps", "created_at", "is_record", "warmup", "record_try"}


def test_workout_without_sets_or_readiness_is_left_out(dana, yossi):
    link_up(yossi, dana)
    yossi.post("/workouts")
    assert dana.get(f"/trainees/{my_id(yossi)}/workouts", params={"since": SINCE}).json() == []


def test_workout_with_only_a_readiness_mark_still_shows(dana, yossi):
    link_up(yossi, dana)
    workout_id = yossi.post("/workouts").json()["id"]
    yossi.patch(f"/workouts/{workout_id}", json={"readiness": "sick"})
    [workout] = dana.get(f"/trainees/{my_id(yossi)}/workouts", params={"since": SINCE}).json()
    assert (workout["set_count"], workout["volume_kg"], workout["readiness"]) == (0, 0, "sick")


def test_since_leaves_out_older_workouts(dana, yossi):
    link_up(yossi, dana)
    train(yossi)
    address = f"/trainees/{my_id(yossi)}/workouts"
    # Sent in Israel's time, like a browser there might. The same moment must count the same
    israel = timezone(timedelta(hours=2))
    minute_ago = datetime.now(israel) - timedelta(minutes=1)
    in_a_minute = datetime.now(israel) + timedelta(minutes=1)
    assert len(dana.get(address, params={"since": minute_ago.isoformat()}).json()) == 1
    assert dana.get(address, params={"since": in_a_minute.isoformat()}).json() == []


def test_until_leaves_out_newer_workouts(dana, yossi):
    link_up(yossi, dana)
    train(yossi)
    address = f"/trainees/{my_id(yossi)}/workouts"
    minute_ago = datetime.now(timezone.utc) - timedelta(minutes=1)
    in_a_minute = datetime.now(timezone.utc) + timedelta(minutes=1)
    # A day on the coach's screen is the span between two midnights, so the end must not count
    assert dana.get(address, params={"since": minute_ago.isoformat(), "until": minute_ago.isoformat()}).json() == []
    assert len(dana.get(address, params={"since": minute_ago.isoformat(), "until": in_a_minute.isoformat()}).json()) == 1


def test_coach_cannot_open_one_trainees_workout_through_another(dana, yossi, noa):
    link_up(yossi, dana)
    noas_workout = train(noa)
    assert dana.get(f"/trainees/{my_id(yossi)}/workouts/{noas_workout}").status_code == 404


def test_looking_does_not_end_a_forgotten_workout(dana, yossi, monkeypatch):
    link_up(yossi, dana)
    train(yossi)
    # From now on every workout counts as forgotten
    monkeypatch.setattr(workouts, "FORGOTTEN_AFTER", timedelta(seconds=-1))
    address = f"/trainees/{my_id(yossi)}/workouts"
    dana.get(address, params={"since": SINCE})
    assert dana.get(address, params={"since": SINCE}).json()[0]["ended_at"] is None


def test_training_shows_in_the_list_only_after_accepting(dana, yossi):
    workout_id = train(yossi)
    yossi.patch(f"/workouts/{workout_id}", json={"readiness": "sick"})
    link_id = request_link(yossi, dana)
    [waiting] = dana.get("/coach-links").json()
    assert (waiting["last_workout_at"], waiting["recent_workouts"]) == (None, [])
    dana.post(f"/coach-links/{link_id}/accept")
    [link] = dana.get("/coach-links").json()
    assert link["last_workout_at"] is not None
    assert link["recent_workouts"] == [link["last_workout_at"]]


def test_a_started_workout_without_sets_does_not_count_as_training(dana, yossi):
    link_up(yossi, dana)
    yossi.post("/workouts")
    [link] = dana.get("/coach-links").json()
    assert (link["last_workout_at"], link["recent_workouts"]) == (None, [])


def test_a_readiness_mark_counts_even_before_the_first_set(dana, yossi):
    link_up(yossi, dana)
    workout_id = yossi.post("/workouts").json()["id"]
    yossi.patch(f"/workouts/{workout_id}", json={"readiness": "sick"})
    [link] = dana.get("/coach-links").json()
    assert link["last_workout_at"] is not None
    assert link["recent_workouts"] == [link["last_workout_at"]]


def test_recent_workouts_go_to_the_right_trainee_and_stop_after_a_week(session):
    for trainee_id in (YOSSI, NOA):
        session.add(CoachLink(coach_id=DANA, trainee_id=trainee_id, created_at=NOW, accepted_at=NOW))
    session.add(Exercise(id=1, name="Squat", primary_muscle="quadriceps", category="strength", level="beginner"))
    now = datetime.now(timezone.utc)
    for trainee_id, days_ago in [(YOSSI, 1), (YOSSI, 3), (YOSSI, 8), (NOA, 2), (RON, 1)]:
        started = now - timedelta(days=days_ago)
        workout = Workout(user_id=trainee_id, started_at=started, ended_at=started)
        session.add(workout)
        session.flush()
        # A workout counts as training once it has a set
        session.add(WorkoutSet(exercise_id=1, weight_kg=80, reps=5, user_id=trainee_id, workout_id=workout.id, created_at=started))
    session.commit()
    links = coaching.list_links(user=session.get(User, DANA), session=session)
    assert {link.trainee_id: len(link.recent_workouts) for link in links} == {YOSSI: 2, NOA: 1}


def test_listing_trainee_workouts_sends_the_same_queries_for_one_or_many(dana, yossi):
    link_up(yossi, dana)
    address = f"/trainees/{my_id(yossi)}/workouts"
    workout_id = train(yossi)
    with_one = count_queries(dana, address, since=SINCE)
    for _ in range(4):
        yossi.post(f"/workouts/{workout_id}/end")
        workout_id = train(yossi)
    assert len(dana.get(address, params={"since": SINCE}).json()) == 5
    assert count_queries(dana, address, since=SINCE) == with_one
