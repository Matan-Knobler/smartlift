"""The check of the calorie target: from weighings and food in the database to an answer that changes the target."""

from datetime import datetime, time, timedelta, timezone

import pytest
from sqlmodel import Session

from database import get_session
from helpers import log_in
from main import app
from models import BodyWeight, CalorieAnswer, FoodEntry

# Real today: the server only takes a day close to its own
TODAY = datetime.now(timezone.utc).date()
MAN = {"birth_year": TODAY.year - 25, "height_cm": 180, "sex": "male", "activity": "low_active", "goal": "bulk"}
URL = f"/nutrition/calorie-check?today={TODAY}"


def add_history(client, days=28, food_days=28, per_day=-0.0114, eaten=3000):
    """A man who eats this many kcal a day (3000 if not said) and slowly loses weight, written straight into the test database."""
    user_id = client.get("/me").json()["id"]
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    for ago in range(days, 0, -2):
        day = TODAY - timedelta(days=ago)
        noon = datetime.combine(day, time(12), timezone.utc)
        session.add(BodyWeight(user_id=user_id, weight_kg=80.2 + per_day * (days - ago), measured_at=noon))
    for ago in range(food_days, 0, -1):
        session.add(FoodEntry(
            user_id=user_id, day=TODAY - timedelta(days=ago), name="Food", amount=eaten // 2, unit="gram", unit_grams=1,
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


def add_answer(client, change_kcal):
    """An accepted change of an earlier check, written straight into the test database."""
    sessions = app.dependency_overrides[get_session]()
    session: Session = next(sessions)
    session.add(CalorieAnswer(
        user_id=client.get("/me").json()["id"], day=TODAY - timedelta(days=50), change_kcal=change_kcal,
        accepted=True, goal=client.get("/profile").json()["goal"], activity=MAN["activity"],
    ))
    session.commit()
    sessions.close()


def cutting(client, per_day=0.0, eaten=3000):
    log_in(client)
    client.put("/profile", json={**MAN, "goal": "cut"})
    add_history(client, per_day=per_day, eaten=eaten)
    return client.get("/nutrition/targets").json()


def test_approved_cuts_never_take_the_target_below_the_limit(client):
    burned = cutting(client)["burned_kcal"]
    add_answer(client, -2000)
    answer = client.get("/nutrition/targets").json()
    assert (answer["reason"], answer["kcal"]) == ("lowest", pytest.approx(burned * 0.75, abs=50))


def test_at_the_lowest_it_says_so_and_not_on_track(client):
    # Eats about the lowest target and doesn't lose
    cutting(client, eaten=2200)
    add_answer(client, -2000)
    answer = client.get(URL).json()
    assert (answer["status"], answer["change_kcal"], answer["limit"]) == ("on_track", 0, "lowest")


def test_approved_additions_stop_too(client):
    log_in(client)
    client.put("/profile", json=MAN)
    # Eats about the highest target and still doesn't gain
    add_history(client, eaten=3700)
    start, burned = (client.get("/nutrition/targets").json()[key] for key in ("kcal", "burned_kcal"))
    add_answer(client, 2000)
    assert kcal(client) == pytest.approx(start + burned * 0.15, abs=50)
    answer = client.get(URL).json()
    assert (answer["status"], answer["limit"]) == ("on_track", "highest")


def test_more_food_moves_the_target_even_after_cuts_beyond_the_limit(client):
    log_in(client)
    client.put("/profile", json={**MAN, "goal": "cut"})
    add_history(client, per_day=-0.15)
    add_answer(client, -2000)
    before = kcal(client)
    proposal = client.get(URL).json()
    assert (proposal["status"], proposal["limit"]) == ("proposal", None) and proposal["change_kcal"] > 0
    client.post(URL, json={"accepted": True, "change_kcal": proposal["change_kcal"]})
    assert kcal(client) == proposal["new_kcal"] == before + proposal["change_kcal"]
