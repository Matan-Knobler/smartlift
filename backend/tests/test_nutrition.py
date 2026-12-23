"""The calories and protein of a day: the numbers, what is missing, and who doesn't get a calorie target."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from helpers import log_in
from main import app
from models import Profile
from nutrition import work_out

YEAR = 2026
MAN = {"birth_year": 2001, "height_cm": 180, "sex": "male", "activity": "medium"}


def targets(weight_kg=80.0, **changes):
    return work_out(Profile(user_id=1, **{**MAN, **changes}), weight_kg, YEAR)


# By hand: 10*80 + 6.25*180 - 5*25 + 5 = 1805 at rest, and 1805 * 1.65 = 2978 burned
@pytest.mark.parametrize("goal, kcal, protein_g", [("maintain", 3000, 130), ("cut", 2550, 160), ("bulk", 3300, 130)])
def test_a_man_of_25(goal, kcal, protein_g):
    answer = targets(goal=goal)
    assert (answer.kcal, answer.protein_g, answer.burned_kcal, answer.goal, answer.reason) == (kcal, protein_g, 3000, goal, None)


def test_a_woman_and_someone_who_did_not_say():
    # 10*60 + 6.25*165 - 5*30 - 161 = 1320 at rest, and * 1.5 = 1980. The middle: 1403 and 2105
    woman = {"birth_year": 1996, "height_cm": 165, "activity": "low", "goal": "maintain"}
    assert targets(60.0, **woman, sex="female").kcal == 2000
    for sex in ("non_binary", "undisclosed"):
        answer = targets(60.0, **woman, sex=sex)
        # Choosing not to say is an answer, so it isn't asked for again
        assert (answer.kcal, answer.guessed) == (2100, [])


def test_more_activity_is_more_calories():
    assert [targets(activity=activity).kcal for activity in ("low", "medium", "high")] == [2700, 3000, 3350]


def test_what_was_left_empty_is_guessed_and_said():
    answer = targets(sex=None, activity=None, goal=None)
    # 1722 at rest, * 1.65 = 2841
    assert (answer.kcal, answer.goal, answer.guessed) == (2850, "maintain", ["sex", "activity"])


@pytest.mark.parametrize("birth_year, minor", [(2012, True), (2009, True), (2008, True), (2007, False)])
def test_under_18_there_is_protein_and_no_calories(birth_year, minor):
    answer = targets(birth_year=birth_year, goal="cut")
    assert (answer.kcal is None, answer.burned_kcal is None, answer.reason == "minor") == (minor, minor, minor)
    # And not the higher protein of a cut
    assert answer.protein_g == (130 if minor else 160)


def test_someone_underweight_does_not_get_a_cut():
    # BMI 18.5 at 1.80 m is 59.94 kg
    answer = targets(59.0, goal="cut")
    assert (answer.goal, answer.reason, answer.kcal) == ("maintain", "underweight", answer.burned_kcal)
    assert targets(60.0, goal="cut").reason is None
    # Gaining is fine
    assert (targets(59.0, goal="bulk").goal, targets(59.0, goal="bulk").reason) == ("bulk", None)


def test_the_target_never_goes_below_1200():
    # 45 kg, 1.50 m, 80 years: about 1050 after the cut
    small = targets(45.0, birth_year=1946, height_cm=150, sex="female", activity="low", goal="cut")
    assert (small.kcal, small.reason, small.goal) == (1200, "lowest", "cut")


def test_protein_stops_growing_with_a_very_high_weight():
    # BMI 30 at 1.80 m is 97.2 kg
    assert targets(97.0, goal="cut").protein_g == 195
    assert targets(150.0, goal="cut").protein_g == 195


# Through the site

FULL = {"birth_year": 1996, "height_cm": 180, "weight_kg": 80.0, "sex": "male", "goal": "cut", "activity": "medium"}


def test_what_is_missing_is_asked_for(client):
    log_in(client)
    nothing = {"goal": None, "reason": None, "kcal": None, "burned_kcal": None, "protein_g": None, "guessed": []}
    assert client.get("/nutrition/targets").json() == {"needs": ["birth_year", "height_cm", "weight_kg"], **nothing}
    client.put("/profile", json={"height_cm": 180, "weight_kg": 80.0})
    assert client.get("/nutrition/targets").json() == {"needs": ["birth_year"], **nothing}


def test_the_target_follows_the_profile(client):
    log_in(client)
    client.put("/profile", json=FULL)
    age = datetime.now(timezone.utc).year - 1996
    burned = (10 * 80 + 6.25 * 180 - 5 * age + 5) * 1.65
    first = client.get("/nutrition/targets").json()
    assert first["needs"] == []
    assert abs(first["kcal"] - burned * 0.85) <= 25
    # Nothing to refresh: the next request already knows
    client.put("/profile", json={**FULL, "weight_kg": 100.0})
    heavier = client.get("/nutrition/targets").json()
    assert heavier["kcal"] > first["kcal"] and heavier["protein_g"] > first["protein_g"]


def test_only_known_activities_and_only_your_own(client):
    log_in(client)
    assert client.put("/profile", json={"activity": "extreme"}).status_code == 422
    client.put("/profile", json=FULL)
    noa = TestClient(client.app)
    assert noa.get("/nutrition/targets").status_code == 401
    log_in(noa, "noa@example.com")
    assert noa.get("/nutrition/targets").json()["needs"] == ["birth_year", "height_cm", "weight_kg"]
