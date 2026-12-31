"""The check of the calorie target: from weighings and food in the database to an answer that changes the target."""

from datetime import datetime, time, timedelta, timezone

import pytest
from sqlmodel import Session

from database import get_session
from helpers import log_in
from main import app
from models import BodyWeight, FoodEntry

# Real today: the server only takes a day close to its own
TODAY = datetime.now(timezone.utc).date()
MAN = {"birth_year": TODAY.year - 25, "height_cm": 180, "sex": "male", "activity": "low_active", "goal": "bulk"}
URL = f"/nutrition/calorie-check?today={TODAY}"


def add_history(client, days=28, food_days=28, per_day=-0.0114):
    """A man who eats 3000 kcal a day and slowly loses weight, written straight into the test database."""
    user_id = client.get("/me").json()["id"]
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    for ago in range(days, 0, -2):
        day = TODAY - timedelta(days=ago)
        noon = datetime.combine(day, time(12), timezone.utc)
        session.add(BodyWeight(user_id=user_id, weight_kg=80.2 + per_day * (days - ago), measured_at=noon))
    for ago in range(food_days, 0, -1):
        session.add(FoodEntry(
            user_id=user_id, day=TODAY - timedelta(days=ago), name="Food", amount=1500, unit="gram", unit_grams=1,
            kcal=200, protein_g=10, carbs_g=20, fat_g=5, created_at=datetime.now(timezone.utc),
        ))
    session.commit()
    sessions.close()


@pytest.fixture
def bulking(client):
    log_in(client)
    client.put("/profile", json=MAN)
    add_history(client)
    return client


def kcal(client):
    return client.get("/nutrition/targets").json()["kcal"]


def test_a_bulk_that_loses_weight_gets_a_suggestion(bulking):
    answer = bulking.get(URL).json()
    assert (answer["status"], answer["change_kcal"], answer["new_kcal"]) == ("proposal", 100, kcal(bulking) + 100)
    assert answer["eaten_kcal"] == 3000 and len(answer["weights"]) == 14


def test_update_changes_the_target_and_undo_takes_it_back(bulking):
    before = kcal(bulking)
    answer = bulking.post(URL, json={"accepted": True, "change_kcal": 100}).json()
    assert (answer["status"], answer["can_undo"], kcal(bulking)) == ("waiting", True, before + 100)
    assert bulking.delete(URL).json()["status"] == "proposal"
    assert kcal(bulking) == before


def test_keep_leaves_the_target_and_waits(bulking):
    before = kcal(bulking)
    answer = bulking.post(URL, json={"accepted": False, "change_kcal": 100}).json()
    assert (answer["status"], answer["days_left"], kcal(bulking)) == ("waiting", 28, before)


def test_only_the_suggested_change_can_be_saved(bulking):
    assert bulking.post(URL, json={"accepted": True, "change_kcal": 1000}).status_code == 409


def test_a_new_goal_starts_over(bulking):
    bulking.post(URL, json={"accepted": True, "change_kcal": 100})
    bulking.put("/profile", json={**MAN, "goal": "maintain"})
    before = kcal(bulking)
    bulking.put("/profile", json=MAN)
    # Going back to the old goal brings its correction back, a different goal never gets it
    assert kcal(bulking) > before
    assert bulking.get(URL).json()["status"] == "waiting"


def test_missing_food_days_are_said(client):
    log_in(client)
    client.put("/profile", json=MAN)
    add_history(client, food_days=11)
    answer = client.get(URL).json()
    assert (answer["status"], answer["food_days_left"], answer["weighings_left"]) == ("waiting", 9, 0)


def test_without_male_or_female_there_is_no_check(client):
    log_in(client)
    client.put("/profile", json={**MAN, "sex": None})
    add_history(client)
    assert client.get(URL).json()["status"] == "off"


def test_only_your_own_data(bulking):
    bulking.post("/logout")
    assert bulking.get(URL).status_code == 401
    log_in(bulking, "dana@example.com")
    assert bulking.get(URL).json()["status"] == "off"
