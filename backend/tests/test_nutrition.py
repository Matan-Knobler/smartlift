"""The calories and protein of a day: the numbers, what is missing, and who doesn't get a calorie target."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from helpers import log_in
from main import app
from models import Profile
from routers.nutrition import burned_in_a_day, work_out

YEAR = 2026
MAN = {"birth_year": 2001, "height_cm": 180, "sex": "male", "activity": "low_active"}
WOMAN = {"birth_year": 1996, "height_cm": 165, "sex": "female", "activity": "inactive"}


def targets(weight_kg=80.0, **changes):
    return work_out(Profile(user_id=1, **{**MAN, **changes}), weight_kg, YEAR)


# By hand: 581.47 - 10.83*25 + 8.30*180 + 14.94*80 = 3000 burned
@pytest.mark.parametrize("goal, kcal, protein_g", [("maintain", 3000, 130), ("cut", 2550, 160), ("bulk", 3300, 130)])
def test_a_man_of_25(goal, kcal, protein_g):
    answer = targets(goal=goal)
    assert (answer.kcal, answer.protein_g, answer.burned_kcal, answer.goal, answer.reason) == (kcal, protein_g, 3000, goal, None)


# By hand: a quarter of the calories is fat, and the rest after the protein is carbs, 4 kcal per gram.
# (3000 * 0.75 - 130 * 4) / 4 = 432, (2550 * 0.75 - 160 * 4) / 4 = 318, (3300 * 0.75 - 130 * 4) / 4 = 489
@pytest.mark.parametrize("goal, carbs_g", [("maintain", 430), ("cut", 320), ("bulk", 490)])
def test_carbs_are_what_is_left(goal, carbs_g):
    assert targets(goal=goal).carbs_g == carbs_g


# By hand, from table S-1, before rounding
@pytest.mark.parametrize("person, weight_kg, burned", [
    (MAN, 80, {"inactive": 2780.32, "low_active": 2999.92, "active": 3180.47, "very_active": 3549.97}),
    (WOMAN, 60, {"inactive": 2021.0, "low_active": 2182.87, "active": 2319.45, "very_active": 2551.68}),
])
def test_the_official_equations(person, weight_kg, burned):
    for activity, kcal in burned.items():
        profile = Profile(user_id=1, **{**person, "activity": activity})
        assert burned_in_a_day(profile, weight_kg, YEAR - person["birth_year"]) == pytest.approx(kcal, abs=0.01)


def test_someone_who_did_not_say_gets_the_middle():
    # 1996, 1.65 m, 60 kg, inactive: a man burns 2346.67 and a woman 2021
    for sex in ("non_binary", "undisclosed"):
        answer = targets(60.0, **{**WOMAN, "sex": sex})
        # Choosing not to say is an answer, so it isn't asked for again
        assert (answer.kcal, answer.guessed) == (2200, [])


def test_what_was_left_empty_is_guessed_and_said():
    answer = targets(sex=None, activity=None, goal=None)
    # A man burns 2999.92 and a woman 575.77 - 7.01*25 + 6.60*180 + 12.14*80 = 2559.72
    assert (answer.kcal, answer.goal, answer.guessed) == (2800, "maintain", ["sex", "activity"])


@pytest.mark.parametrize("birth_year, minor", [(2012, True), (2009, True), (2008, True), (2007, False)])
def test_under_18_there_is_protein_and_no_calories(birth_year, minor):
    answer = targets(birth_year=birth_year, goal="cut")
    assert (answer.kcal is None, answer.burned_kcal is None, answer.reason == "minor") == (minor, minor, minor)
    assert (answer.carbs_g is None) == minor
    # And not the higher protein of a cut
    assert answer.protein_g == (120 if minor else 160)


def test_someone_underweight_does_not_get_a_cut():
    # BMI 18.5 at 1.80 m is 59.94 kg
    answer = targets(59.0, goal="cut")
    assert (answer.goal, answer.reason, answer.kcal) == ("maintain", "underweight", answer.burned_kcal)
    assert targets(60.0, goal="cut").reason is None
    # Gaining is fine
    assert (targets(59.0, goal="bulk").goal, targets(59.0, goal="bulk").reason) == ("bulk", None)


def test_there_is_a_lowest_target():
    small = {"birth_year": 1946, "height_cm": 150, "activity": "inactive", "goal": "cut"}
    # A woman of 45 kg burns 1409, and 1198 after the cut. A man of 50 kg burns 1567, and 1332
    woman, man, unsaid = (targets(kg, **small, sex=sex) for kg, sex in ((45.0, "female"), (50.0, "male"), (50.0, "undisclosed")))
    assert (woman.kcal, woman.reason, woman.goal) == (1200, "lowest", "cut")
    assert (man.kcal, man.reason) == (1500, "lowest")
    # The middle burns 1517, so the lowest still fits
    assert (unsaid.kcal, unsaid.reason) == (1500, "lowest")


def test_the_lowest_is_never_more_than_what_is_burned():
    # A man of 89, 1.45 m and 45 kg burns 1366
    answer = targets(45.0, birth_year=1937, height_cm=145, activity="inactive", goal="cut")
    assert (answer.kcal, answer.burned_kcal, answer.reason) == (1350, 1350, "lowest")


def test_protein_stops_growing_with_a_very_high_weight():
    # BMI 30 at 1.80 m is 97.2 kg
    assert targets(97.0, goal="cut").protein_g == 195
    assert targets(150.0, goal="cut").protein_g == 195


# Through the site

FULL = {"birth_year": 1996, "height_cm": 180, "weight_kg": 80.0, "sex": "male", "goal": "cut", "activity": "low_active"}


def test_what_is_missing_is_asked_for(client):
    log_in(client)
    nothing = {"goal": None, "reason": None, "kcal": None, "burned_kcal": None, "protein_g": None, "carbs_g": None, "guessed": []}
    assert client.get("/nutrition/targets").json() == {"needs": ["birth_year", "height_cm", "weight_kg"], **nothing}
    client.put("/profile", json={"height_cm": 180, "weight_kg": 80.0})
    assert client.get("/nutrition/targets").json() == {"needs": ["birth_year"], **nothing}


def test_the_target_follows_the_profile(client):
    log_in(client)
    client.put("/profile", json=FULL)
    age = datetime.now(timezone.utc).year - 1996
    burned = 581.47 - 10.83 * age + 8.30 * 180 + 14.94 * 80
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
