"""Deleting an account: it takes everything of that user, and nothing of anyone else."""

from datetime import date, datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, func, select

from routers import account
from routers.password_reset import hash_secret
from database import get_session
from helpers import VALID_PROGRAM, VALID_SET, log_in
from login_limiter import LoginLimiter
from main import app
from models import CalorieAnswer, ExerciseFeel, ExerciseSwap, PasswordReset, SetAnalysis, SignUpCode, WorkoutSet, StrengthGoal, WeightGoal, Workout, WorkoutSwap

# Every table delete_user_data knows about, plus the shared exercise library, which stays
KNOWN_TABLES = {
    "user", "exercise", "workout", "workoutset", "injury", "coachlink",
    "coachnote", "program", "programday", "programexercise", "profile", "bodyweight", "calorieanswer",
    "weightgoal", "strengthgoal", "exercisefeel", "exerciseswap", "workoutswap", "foodentry", "userfood",
    "passwordreset", "setanalysis", "signupcode",
}
PASSWORD = {"password": "mypassword1"}


@pytest.fixture(autouse=True)
def fresh_password_limiter(monkeypatch):
    """Every test starts with no wrong passwords counted."""
    monkeypatch.setattr(account, "password_limiter", LoginLimiter())


def count_rows() -> dict[str, int]:
    """How many rows each table of the test database has."""
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    counts = {
        name: session.exec(select(func.count()).select_from(table)).one()
        for name, table in SQLModel.metadata.tables.items()
    }
    sessions.close()
    return counts


def add_goals(user_id: int, email: str) -> None:
    """Goals, a reset code and a sign-up code, written straight into the test database."""
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    session.add(WeightGoal(user_id=user_id, target_kg=75))
    session.add(CalorieAnswer(user_id=user_id, day=date(2026, 1, 1), change_kcal=100, accepted=True, goal="bulk"))
    session.add(StrengthGoal(user_id=user_id, exercise_id=VALID_SET["exercise_id"], target_kg=80))
    session.add(PasswordReset(user_id=user_id, request_hash=str(user_id), code_hash="", created_at=datetime.now(timezone.utc)))
    session.add(SignUpCode(email_hash=hash_secret(email), request_hash=str(user_id), code_hash="", created_at=datetime.now(timezone.utc)))
    session.commit()
    sessions.close()


def add_feel(workout_id: int) -> None:
    """An answer about an exercise of the workout and both kinds of swap, written straight into the test database."""
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    exercise_id = VALID_SET["exercise_id"]
    session.add(ExerciseFeel(workout_id=workout_id, exercise_id=exercise_id, area="knee", hurt=True))
    owner = session.get(Workout, workout_id).user_id
    session.add(ExerciseSwap(user_id=owner, exercise_id=exercise_id, swap_exercise_id=exercise_id, created_at=datetime.now(timezone.utc)))
    session.add(WorkoutSwap(workout_id=workout_id, position=0, exercise_id=exercise_id))
    set_id = session.exec(select(WorkoutSet.id).where(WorkoutSet.workout_id == workout_id)).first()
    session.add(SetAnalysis(set_id=set_id, reps=[["depth"]], checked=True))
    session.commit()
    sessions.close()


def linked_pair(coach: TestClient) -> TestClient:
    """A coach and a trainee with something in every table. Returns the trainee's client."""
    trainee = TestClient(app)
    log_in(coach, "dana@example.com", "coach")
    log_in(trainee)
    code = coach.post("/coach-code").json()["coach_code"]
    link_id = trainee.post("/coach-links", json={"code": code}).json()["id"]
    coach.post(f"/coach-links/{link_id}/accept")
    trainee_id = trainee.get("/me").json()["id"]

    for person in (coach, trainee):
        assert person.post("/sets", json=VALID_SET).status_code == 201
        assert person.post("/injuries", json={"area": "knee"}).status_code == 201
        assert person.put("/profile", json={"height_cm": 180, "weight_kg": 80}).status_code == 200
        product = {"name": "Protein bar", "kcal": 380, "protein_g": 33, "carbs_g": 35, "fat_g": 12}
        food_id = person.post("/foods/mine", json=product).json()["id"]
        eaten = {"day": datetime.now(timezone.utc).date().isoformat(), "user_food_id": food_id, "amount": 60, "unit": "gram"}
        assert person.post("/food-log", json=eaten).status_code == 201
        me = person.get("/me").json()
        add_goals(me["id"], me["email"])
        add_feel(person.get("/workouts/current").json()["id"])
    assert trainee.post("/programs", json=VALID_PROGRAM).status_code == 201
    assert coach.post(f"/trainees/{trainee_id}/programs", json=VALID_PROGRAM).status_code == 201
    workout_id = trainee.get("/workouts/current").json()["id"]
    note = {"text": "Good", "workout_id": workout_id}
    assert coach.post(f"/trainees/{trainee_id}/notes", json=note).status_code == 201
    return trainee


def test_every_table_is_known():
    # Fails when a new table is added and account deletion doesn't know about it
    assert set(SQLModel.metadata.tables) == KNOWN_TABLES


def test_trainee_delete_removes_all_their_rows(client):
    trainee = linked_pair(client)
    before = count_rows()
    assert all(before.values()), before

    assert trainee.post("/me/delete", json=PASSWORD).status_code == 204

    # Only the coach's own set, workout, injury, profile, goals and food are left
    assert count_rows() == {
        **{name: 0 for name in KNOWN_TABLES},
        "exercise": before["exercise"], "user": 1, "workout": 1, "workoutset": 1, "injury": 1, "exerciseswap": 1,
        "profile": 1, "bodyweight": 1, "calorieanswer": 1, "weightgoal": 1, "strengthgoal": 1, "exercisefeel": 1, "workoutswap": 1,
        "foodentry": 1, "userfood": 1, "passwordreset": 1, "setanalysis": 1, "signupcode": 1,
    }
    assert trainee.get("/me").status_code == 401
    assert client.get("/coach-links").json() == []


def test_coach_delete_takes_their_notes_and_plans_only(client):
    trainee = linked_pair(client)

    assert client.post("/me/delete", json=PASSWORD).status_code == 204

    counts = count_rows()
    assert (counts["user"], counts["coachlink"], counts["coachnote"]) == (1, 0, 0)
    # The trainee's own plan and training stay
    assert (counts["program"], counts["programday"], counts["programexercise"]) == (1, 1, 1)
    assert (counts["workout"], counts["workoutset"], counts["injury"]) == (1, 1, 1)
    assert trainee.get("/programs/current").status_code == 200


def test_wrong_password_deletes_nothing(client):
    log_in(client)
    assert client.post("/me/delete", json={"password": "wrongpassword"}).status_code == 403
    assert count_rows()["user"] == 1


def test_too_many_wrong_passwords_are_blocked(client):
    log_in(client)
    for _ in range(5):
        client.post("/me/delete", json={"password": "wrongpassword"})
    answer = client.post("/me/delete", json=PASSWORD)
    assert answer.status_code == 429
    assert "Retry-After" in answer.headers
    assert count_rows()["user"] == 1


def test_needs_a_logged_in_user(client):
    assert client.post("/me/delete", json=PASSWORD).status_code == 401


def test_the_email_can_sign_up_again(client):
    log_in(client)
    client.post("/me/delete", json=PASSWORD)
    log_in(client)
    assert client.get("/me").status_code == 200


NEW_PASSWORD = "a-better-one-9"


def change_password(client, current="mypassword1", new=NEW_PASSWORD):
    return client.post("/me/password", json={"current_password": current, "new_password": new})


def can_log_in(password: str) -> bool:
    answer = TestClient(app).post("/login", json={"email": "matan@example.com", "password": password})
    return answer.status_code == 200


def test_changing_the_password(client):
    log_in(client)
    assert change_password(client).status_code == 204
    assert can_log_in(NEW_PASSWORD)
    assert not can_log_in("mypassword1")


def test_changing_the_password_logs_out_only_the_other_devices(client):
    log_in(client)
    other_phone = TestClient(app)
    other_phone.post("/login", json={"email": "matan@example.com", "password": "mypassword1"})
    change_password(client)
    assert client.get("/me").status_code == 200
    assert other_phone.get("/me").status_code == 401


def test_changing_the_password_needs_the_current_one(client):
    log_in(client)
    assert change_password(client, current="wrongpassword").status_code == 403
    assert can_log_in("mypassword1")
    assert TestClient(app).post("/me/password", json={"current_password": "a", "new_password": NEW_PASSWORD}).status_code == 401


def test_the_new_password_follows_the_sign_up_rules(client):
    log_in(client)
    for bad in ("short", "password123", "a" * 129):
        assert change_password(client, new=bad).status_code == 422, bad


def test_guessing_the_current_password_is_blocked(client):
    log_in(client)
    for _ in range(5):
        change_password(client, current="wrongpassword")
    assert change_password(client).status_code == 429
