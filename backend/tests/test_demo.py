"""Trying the app without an account (routers/demo.py)."""

from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlmodel import Session, col, func, select

from database import get_session
from demo_accounts import is_demo
from main import app
from models import User, WorkoutSet
from routers import demo

BODY = {"language": "he", "today": date.today().isoformat()}


def database() -> Session:
    return next(app.dependency_overrides[get_session]())


def start(client) -> dict:
    client.cookies.clear()
    response = client.post("/demo", json=BODY)
    assert response.status_code == 201, response.text
    return response.json()


def count(model) -> int:
    with database() as session:
        return session.exec(select(func.count()).select_from(model)).one()


def sign_up(client, email="real@example.com", role="trainee"):
    client.cookies.clear()
    body = {"email": email, "password": "lift-test-pass-9", "role": role}
    assert client.post("/users", json=body).status_code == 201
    assert client.post("/login", json={"email": email, "password": body["password"]}).status_code == 200


def test_a_demo_opens_with_history_and_a_coach(client):
    user = start(client)
    assert is_demo(user["email"]) and user["role"] == "trainee"
    assert client.get("/me").json()["id"] == user["id"]
    assert len(client.get("/sets").json()) > 300
    assert [link["email"].split(".")[0] for link in client.get("/coach-links").json()] == ["coach"]
    assert client.get("/programs/current").json()[0]["name"] == "דחיפה, משיכה, רגליים"


def test_the_demo_has_a_calorie_suggestion(client):
    start(client)
    check = client.get("/nutrition/calorie-check", params={"today": BODY["today"]})
    assert check.status_code == 200, check.text
    assert check.json()["status"] == "proposal" and check.json()["change_kcal"] < 0
    assert 2200 < check.json()["eaten_kcal"] < 2600


def test_switching_goes_to_the_coach_of_the_same_demo_and_back(client):
    first = start(client)
    second = start(client)
    coach = client.post("/demo/switch?to=coach").json()
    assert coach["role"] == "coach"
    links = client.get("/coach-links").json()
    assert [link["trainee_id"] for link in links] == [second["id"]] != [first["id"]]
    assert client.get(f"/trainees/{second['id']}/workouts", params={"since": "2020-01-01T00:00:00Z"}).json()
    assert client.get(f"/trainees/{first['id']}/workouts", params={"since": "2020-01-01T00:00:00Z"}).status_code == 404
    # The same request again, as after a lost answer, stays where it is
    assert client.post("/demo/switch?to=coach").json()["id"] == coach["id"]
    assert client.post("/demo/switch?to=trainee").json()["id"] == second["id"]


def test_a_real_user_cannot_switch_and_keeps_their_account(client):
    sign_up(client)
    real = client.get("/me").json()
    assert client.post("/demo/switch?to=coach").status_code == 403
    again = client.post("/demo", json=BODY)
    assert (again.status_code, again.json()["id"]) == (200, real["id"])
    assert count(User) == 1


def test_nobody_can_sign_up_log_in_or_reset_with_a_demo_address(client):
    email = start(client)["email"]
    client.cookies.clear()
    body = {"email": email, "password": "lift-test-pass-9", "role": "trainee"}
    assert client.post("/users", json=body).status_code == 422
    assert client.post("/login", json={"email": email, "password": "not-a-real-password"}).status_code == 422
    assert client.post("/password-reset", json={"email": email}).status_code in (422, 501)


def test_a_demo_cannot_reach_outside_itself(client):
    sign_up(client, "coach@example.com", "coach")
    code = client.post("/coach-code").json()["coach_code"]
    start(client)
    link = client.get("/coach-links").json()[0]["id"]
    assert client.post("/coach-links", json={"code": code}).status_code == 403
    assert client.delete(f"/coach-links/{link}").status_code == 403
    assert client.get("/foods/barcode/7290000000008").status_code == 403
    assert client.post("/me/delete", json={"password": "not-a-real-password"}).status_code == 403
    client.post("/demo/switch?to=coach")
    assert client.post("/coach-code").status_code == 403


def test_another_site_cannot_open_a_demo_with_a_plain_form(client):
    client.cookies.clear()
    body = '{"language": "he", "today": "2027-01-01"}'
    response = client.post("/demo", content=body, headers={"Content-Type": "text/plain"})
    assert response.status_code == 422
    assert count(User) == 0


def age(hours: int) -> None:
    with database() as session:
        for user in session.exec(select(User).where(col(User.email).like("%@demo.invalid"))):
            user.created_at = datetime.now(timezone.utc) - timedelta(hours=hours)
            session.add(user)
        session.commit()


def test_after_a_day_the_demo_is_closed_and_then_deleted(client):
    start(client)
    age(25)
    assert client.get("/me").status_code == 401
    start(client)
    assert count(User) == 2
    with database() as session:
        demo.delete_old_demos(session)
    assert count(User) == 2


def test_cleaning_deletes_every_row_and_leaves_real_users(client):
    sign_up(client)
    start(client)
    age(25)
    with database() as session:
        demo.delete_old_demos(session)
    assert count(User) == 1
    assert count(WorkoutSet) == 0


def test_the_hourly_limit_and_the_total(client, monkeypatch):
    monkeypatch.setattr(demo, "DEMOS_PER_HOUR", 2)
    start(client)
    start(client)
    client.cookies.clear()
    assert client.post("/demo", json=BODY).status_code == 429
    # Real sign-ups don't care how many demos there are
    monkeypatch.setattr("limits.SIGN_UPS_PER_HOUR", 1)
    sign_up(client)
    age(2)
    monkeypatch.setattr(demo, "DEMOS_AT_ONCE", 2)
    start(client)
    assert count(User) == 5


def test_an_english_visitor_gets_english(client):
    client.cookies.clear()
    assert client.post("/demo", json={"language": "en", "today": BODY["today"]}).status_code == 201
    assert client.get("/programs/current").json()[0]["name"] == "Push, Pull, Legs"
    assert client.get("/food-log", params={"day": BODY["today"]}).json()[0]["name"] == "Egg"
