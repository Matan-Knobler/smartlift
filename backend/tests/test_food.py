"""The food list, a user's own products, and what they ate each day."""

from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from routers import food
from helpers import count_queries, log_in
from main import app

TODAY = datetime.now(timezone.utc).date()
RICE = {"day": TODAY.isoformat(), "food_key": "white-rice-cooked", "amount": 250, "unit": "gram"}
BAR = {"name": "Protein bar", "kcal": 380, "protein_g": 33, "carbs_g": 35, "fat_g": 12, "unit_grams": 60}


@pytest.fixture
def me(client):
    log_in(client)
    return client


@pytest.fixture
def other(client):
    person = TestClient(app)
    log_in(person, "yossi@example.com")
    return person


def day_of(person, day: date = TODAY) -> list[dict]:
    return person.get("/food-log", params={"day": day.isoformat()}).json()


# The list itself

def test_every_food_adds_up():
    """The energy fits what the food is made of, so a number in the wrong place fails here."""
    for item in food.load_foods().values():
        parts = item["protein_g"] + item["carbs_g"] + item["fat_g"] + (item["fiber_g"] or 0) + item.get("alcohol_g", 0)
        assert parts <= 101, item["key"]
        kcal = 4 * item["protein_g"] + 4 * item["carbs_g"] + 9 * item["fat_g"] + 2 * (item["fiber_g"] or 0) + 7 * item.get("alcohol_g", 0)
        # Paprika is a third fiber and cumin is mostly seed oil, so the general numbers per gram overshoot both
        if item["key"] not in ("moh-8787", "cumin"):
            assert kcal == pytest.approx(item["kcal"], abs=max(12, 0.12 * item["kcal"])), item["key"]
        assert (item["sugars_g"] or 0) <= item["carbs_g"] + 1, item["key"]
        assert (item["saturated_fat_g"] or 0) <= item["fat_g"] + 0.1, item["key"]


def test_every_food_can_be_shown_and_has_a_source():
    foods = list(food.load_foods().values())
    for field in ("key", "name_he", "name_en"):
        assert len({item[field] for item in foods}) == len(foods), field
    for item in foods:
        assert any("א" <= letter <= "ת" for letter in item["name_he"]), item["key"]
        assert item["source"].split(":")[0] in ("moh", "usda"), item["key"]
        assert len({unit["unit"] for unit in item["units"]}) == len(item["units"]), item["key"]


def test_one_line_for_a_dish():
    """The same schnitzel fried in four oils is one line, and a brand stays something to search by."""
    names = [item["name_he"] for item in food.load_foods().values()]
    assert names.count("שניצל עוף מטוגן") == 1
    assert not [name for name in names if "שניצל" in name and "בשמן" in name]


def test_the_list(me):
    answer = me.get("/foods")
    rice = next(item for item in answer.json() if item["key"] == "white-rice-cooked")
    assert (rice["kcal"], rice["protein_g"], rice["name_he"]) == (130, 2.7, "אורז לבן, מבושל")
    assert answer.headers["cache-control"].startswith("private")


# The log

def test_eating_by_grams_and_by_unit(me):
    assert me.post("/food-log", json=RICE).status_code == 201
    assert me.post("/food-log", json={**RICE, "food_key": "egg", "amount": 2, "unit": "unit"}).status_code == 201
    rice, egg = day_of(me)
    assert (rice["name"], rice["amount"], rice["unit_grams"], rice["kcal"]) == ("אורז לבן, מבושל", 250, 1, 130)
    # A medium egg, from the Ministry of Health
    assert (egg["amount"], egg["unit"], egg["unit_grams"]) == (2, "unit", 49.5)


def test_each_day_has_its_own_list(me):
    yesterday = TODAY - timedelta(days=1)
    me.post("/food-log", json={**RICE, "day": yesterday.isoformat()})
    assert (len(day_of(me)), len(day_of(me, yesterday))) == (0, 1)


# A day more on each side, for users in other time zones
@pytest.mark.parametrize("days, status", [(1, 201), (2, 422), (-8, 201), (-9, 422)])
def test_only_the_last_week_can_change(me, days, status):
    assert me.post("/food-log", json={**RICE, "day": (TODAY + timedelta(days=days)).isoformat()}).status_code == status


def test_an_old_entry_can_be_read_but_not_changed(me, monkeypatch):
    entry_id = me.post("/food-log", json={**RICE, "day": (TODAY - timedelta(days=5)).isoformat()}).json()["id"]
    monkeypatch.setattr(food, "DAYS_BACK", 2)
    assert me.patch(f"/food-log/{entry_id}", json={"amount": 1, "unit": "gram"}).status_code == 422
    assert me.delete(f"/food-log/{entry_id}").status_code == 422
    assert len(day_of(me, TODAY - timedelta(days=5))) == 1


@pytest.mark.parametrize("change, status", [
    ({"amount": 0}, 422),
    ({"amount": -5}, 422),
    ({"amount": 5001}, 422),
    # 40 cups of 158 grams
    ({"amount": 40, "unit": "cup"}, 422),
    ({"unit": "slice"}, 422),
    ({"unit": "barrel"}, 422),
    ({"amount": "250"}, 422),
    ({"day": "yesterday"}, 422),
    ({"kcal": 5}, 422),
    ({"food_key": None}, 422),
    ({"user_food_id": 1}, 422),
    ({"food_key": "no-such-food"}, 404),
])
def test_what_is_refused(me, change, status):
    assert me.post("/food-log", json={**RICE, **change}).status_code == status
    assert day_of(me) == []


def test_the_same_tap_twice_is_one_entry(me, other):
    tap = {**RICE, "client_id": "11111111-aaaa"}
    first, second = me.post("/food-log", json=tap), me.post("/food-log", json=tap)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json() == second.json()
    # Someone else's id doesn't get in the way
    assert other.post("/food-log", json=tap).status_code == 201
    assert len(day_of(me)) == 1


def test_changing_the_amount_and_deleting(me):
    entry_id = me.post("/food-log", json=RICE).json()["id"]
    changed = me.patch(f"/food-log/{entry_id}", json={"amount": 2, "unit": "cup"}).json()
    assert (changed["amount"], changed["unit"], changed["unit_grams"], changed["kcal"]) == (2, "cup", 158, 130)
    assert me.patch(f"/food-log/{entry_id}", json={"amount": 1, "unit": "slice"}).status_code == 422
    assert me.delete(f"/food-log/{entry_id}").status_code == 204
    assert day_of(me) == []


def test_a_fix_in_the_list_does_not_change_the_past(me, monkeypatch):
    me.post("/food-log", json=RICE)
    fixed = {**food.load_foods()["white-rice-cooked"], "kcal": 999}
    monkeypatch.setattr(food, "load_foods", lambda: {"white-rice-cooked": fixed})
    assert day_of(me)[0]["kcal"] == 130
    assert me.post("/food-log", json=RICE).json()["kcal"] == 999


def test_a_food_that_left_the_list(me, monkeypatch):
    entry_id = me.post("/food-log", json={**RICE, "amount": 1, "unit": "cup"}).json()["id"]
    monkeypatch.setattr(food, "load_foods", dict)
    assert day_of(me)[0]["name"] == "אורז לבן, מבושל"
    assert me.get("/food-log/recent").json() == []
    # Its amount can still be fixed, by grams or by the unit it was saved with
    assert me.patch(f"/food-log/{entry_id}", json={"amount": 2, "unit": "cup"}).json()["unit_grams"] == 158
    assert me.patch(f"/food-log/{entry_id}", json={"amount": 100, "unit": "gram"}).status_code == 200


def test_recent_shows_each_food_once_with_the_last_amount(me, other):
    bar_id = me.post("/foods/mine", json=BAR).json()["id"]
    me.post("/food-log", json=RICE)
    me.post("/food-log", json={"day": RICE["day"], "user_food_id": bar_id, "amount": 1, "unit": "unit"})
    me.post("/food-log", json={**RICE, "amount": 300})
    other.post("/food-log", json={**RICE, "food_key": "egg"})
    assert [(entry["name"], entry["amount"]) for entry in me.get("/food-log/recent").json()] == [
        ("אורז לבן, מבושל", 300), ("Protein bar", 1),
    ]


# What is eaten together

def eat(person, day: date, *keys: str):
    for key in keys:
        assert person.post("/food-log", json={"day": day.isoformat(), "food_key": key, "amount": 20, "unit": "gram"}).status_code == 201


def habit_of(person, key: str) -> list[str] | None:
    found = [habit for habit in person.get("/food-log/habits").json() if habit["food_key"] == key]
    return [entry["food_key"] for entry in found[0]["goes_with"]] if found else None


def test_what_goes_with_a_food_is_in_the_list_and_has_that_unit(me):
    foods = {item["key"]: item for item in me.get("/foods").json()}
    pairs = [(item["key"], offered) for item in foods.values() for offered in item["goes_with"]]
    assert pairs
    for key, offered in pairs:
        assert offered["key"] != key
        assert offered["unit"] in ["gram", *(unit["unit"] for unit in foods[offered["key"]]["units"])], (key, offered)


def test_the_group_reaches_the_browser(me):
    assert {item["key"]: item["group"] for item in me.get("/foods").json()}["honey"] == "other"


def test_a_habit_starts_on_the_third_day(me, other):
    for back in (1, 2):
        eat(me, TODAY - timedelta(days=back), "tomato", "olive-oil")
    assert habit_of(me, "tomato") is None
    eat(me, TODAY, "tomato", "olive-oil")
    assert habit_of(me, "tomato") == ["olive-oil"]
    # What came first isn't an addition to what came after it
    assert habit_of(me, "olive-oil") == []
    assert other.get("/food-log/habits").json() == []


def test_what_is_rarely_added_is_not_a_habit_and_twice_in_a_day_counts_once(me):
    eat(me, TODAY, "tomato", "olive-oil", "tomato", "olive-oil")
    for back in (1, 2):
        eat(me, TODAY - timedelta(days=back), "tomato")
    assert habit_of(me, "tomato") == []


def test_another_meal_is_not_an_addition(me, monkeypatch):
    monkeypatch.setattr(food, "SAME_MEAL", timedelta(minutes=-1))
    for back in range(3):
        eat(me, TODAY - timedelta(days=back), "tomato", "olive-oil")
    assert habit_of(me, "tomato") == []


def test_a_habit_survives_a_deleted_product_and_offers_the_last_amount(me):
    bar_id = me.post("/foods/mine", json=BAR).json()["id"]
    for back in range(3):
        day = (TODAY - timedelta(days=back)).isoformat()
        me.post("/food-log", json={**RICE, "day": day})
        me.post("/food-log", json={"day": day, "user_food_id": bar_id, "amount": back + 1, "unit": "unit"})
    [habit] = [one for one in me.get("/food-log/habits").json() if one["food_key"] == RICE["food_key"]]
    assert [(entry["name"], entry["amount"]) for entry in habit["goes_with"]] == [("Protein bar", 3)]
    me.delete(f"/foods/mine/{bar_id}")
    assert habit_of(me, RICE["food_key"]) == []


def test_habits_cost_one_query_however_much_was_eaten(me):
    eat(me, TODAY, "tomato")
    before = count_queries(me, "/food-log/habits")
    eat(me, TODAY, "egg", "banana", "apple")
    assert count_queries(me, "/food-log/habits") == before


# Products from a package

def test_a_product_keeps_what_the_package_does_not_say_empty(me):
    saved = me.post("/foods/mine", json=BAR).json()
    assert (saved["sugars_g"], saved["sodium_mg"]) == (None, None)
    assert me.get("/foods/mine").json() == [saved]


@pytest.mark.parametrize("change", [
    {"name": "   "}, {"name": "x" * 81}, {"name": "a\x00b"}, {"kcal": 901}, {"kcal": -1}, {"protein_g": 101},
    # Together more than 100 grams
    {"protein_g": 60, "carbs_g": 60},
    {"sugars_g": 40}, {"saturated_fat_g": 20}, {"unit_grams": 0}, {"user_id": 2}, {"kcal": None},
])
def test_a_product_that_is_refused(me, change):
    assert me.post("/foods/mine", json={**BAR, **change}).status_code == 422


def test_fixing_a_product_fixes_the_last_week_only(me, monkeypatch):
    bar_id = me.post("/foods/mine", json=BAR).json()["id"]
    long_ago = TODAY - timedelta(days=9)
    eaten = {"day": RICE["day"], "user_food_id": bar_id, "amount": 1, "unit": "unit"}
    me.post("/food-log", json=eaten)
    me.post("/food-log", json={**eaten, "amount": 30, "unit": "gram"})
    me.post("/food-log", json=RICE)
    with monkeypatch.context() as patch:
        patch.setattr(food, "DAYS_BACK", 30)
        assert me.post("/food-log", json={**eaten, "day": long_ago.isoformat()}).status_code == 201

    fixed = {**BAR, "name": "Bar", "kcal": 400, "unit_grams": 50}
    assert me.put(f"/foods/mine/{bar_id}", json=fixed).json()["kcal"] == 400
    assert [(entry["name"], entry["kcal"], entry["unit_grams"]) for entry in day_of(me)] == [
        ("Bar", 400, 50), ("Bar", 400, 1), ("אורז לבן, מבושל", 130, 1),
    ]
    assert [(entry["name"], entry["kcal"], entry["unit_grams"]) for entry in day_of(me, long_ago)] == [("Protein bar", 380, 60)]


def test_the_same_form_sent_again_is_one_product(me, other):
    form = {**BAR, "client_id": "form-0001-abcdef"}
    first = me.post("/foods/mine", json=form)
    # Fixed on the screen before trying again
    second = me.post("/foods/mine", json={**form, "kcal": 390})
    assert (first.status_code, second.status_code) == (201, 200)
    assert [(item["id"], item["kcal"]) for item in me.get("/foods/mine").json()] == [(first.json()["id"], 390)]
    # The same id from someone else is their own product
    assert other.post("/foods/mine", json=form).status_code == 201


def test_deleting_a_product_keeps_the_past(me):
    bar_id = me.post("/foods/mine", json=BAR).json()["id"]
    eaten = {"day": RICE["day"], "user_food_id": bar_id, "amount": 1, "unit": "unit"}
    entry_id = me.post("/food-log", json=eaten).json()["id"]
    assert me.delete(f"/foods/mine/{bar_id}").status_code == 204
    assert (day_of(me)[0]["name"], day_of(me)[0]["user_food_id"]) == ("Protein bar", None)
    assert me.get("/food-log/recent").json() == []
    assert me.patch(f"/food-log/{entry_id}", json={"amount": 2, "unit": "unit"}).json()["unit_grams"] == 60


# Privacy and limits

def test_nobody_reaches_the_food_of_someone_else(me, other):
    bar_id = me.post("/foods/mine", json=BAR).json()["id"]
    entry_id = me.post("/food-log", json=RICE).json()["id"]
    assert (day_of(other), other.get("/foods/mine").json(), other.get("/food-log/recent").json()) == ([], [], [])
    assert other.put(f"/foods/mine/{bar_id}", json=BAR).status_code == 404
    assert other.delete(f"/foods/mine/{bar_id}").status_code == 404
    assert other.post("/food-log", json={"day": RICE["day"], "user_food_id": bar_id, "amount": 1, "unit": "gram"}).status_code == 404
    assert other.patch(f"/food-log/{entry_id}", json={"amount": 1, "unit": "gram"}).status_code == 404
    assert other.delete(f"/food-log/{entry_id}").status_code == 404
    assert (len(day_of(me)), len(me.get("/foods/mine").json())) == (1, 1)


@pytest.mark.parametrize("method, path", [
    ("GET", "/foods"), ("GET", "/foods/mine"), ("POST", "/foods/mine"), ("PUT", "/foods/mine/1"), ("DELETE", "/foods/mine/1"),
    ("GET", "/food-log?day=2026-12-24"), ("GET", "/food-log/recent"), ("GET", "/food-log/habits"), ("POST", "/food-log"), ("PATCH", "/food-log/1"), ("DELETE", "/food-log/1"),
])
def test_everything_needs_a_login(client, method, path):
    assert client.request(method, path).status_code == 401


def test_the_daily_limits(me, monkeypatch):
    monkeypatch.setattr(food, "FOOD_ENTRIES_PER_DAY", 2)
    monkeypatch.setattr(food, "USER_FOODS_PER_DAY", 2)
    assert [me.post("/food-log", json=RICE).status_code for _ in range(3)] == [201, 201, 429]
    assert [me.post("/foods/mine", json=BAR).status_code for _ in range(3)] == [201, 201, 429]


def test_a_long_day_costs_the_same_as_a_short_one(me):
    me.post("/food-log", json=RICE)
    before = [count_queries(me, "/food-log", day=RICE["day"]), count_queries(me, "/food-log/recent")]
    for key in ("egg", "banana", "apple", "tomato"):
        me.post("/food-log", json={**RICE, "food_key": key})
    assert [count_queries(me, "/food-log", day=RICE["day"]), count_queries(me, "/food-log/recent")] == before


def test_an_entry_says_which_tap_it_came_from(me):
    me.post("/food-log", json={**RICE, "client_id": "22222222-bbbb"})
    assert [entry["client_id"] for entry in day_of(me)] == ["22222222-bbbb"]
