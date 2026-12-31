"""Scanning a product: what we ask Open Food Facts and what we accept from it. No test touches the real site."""

import io
import json
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError

import pytest

import barcode
from helpers import log_in
from limits import Quota
from routers import food

CODE = "7290110577254"
PRODUCT = {"product_name": "Pro Coffee", "product_name_he": "משקה קפה", "serving_quantity": "350",
           "nutriments": {"energy-kcal_100g": 37, "proteins_100g": 7.2, "carbohydrates_100g": "2.1", "fat_100g": 0,
                          "sodium_100g": 0.081}}


@pytest.fixture
def me(client):
    log_in(client)
    return client


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    barcode.look_up.cache_clear()
    monkeypatch.setattr(barcode, "site_quota", Quota(15, 60))
    monkeypatch.setattr(food, "scans", Quota(60, 86400))


def answer(monkeypatch, reply) -> list:
    """Puts `reply` in place of the site. Returns the requests that were made."""
    asked = []

    def fake(request, timeout):
        asked.append(request)
        if isinstance(reply, Exception):
            raise reply
        return io.BytesIO(reply if isinstance(reply, bytes) else json.dumps(reply).encode())

    monkeypatch.setattr(barcode, "urlopen", fake)
    return asked


def scan(person, code=CODE):
    return person.get(f"/foods/barcode/{code}")


def test_a_product_that_is_there(me, monkeypatch):
    asked = answer(monkeypatch, {"status": 1, "product": PRODUCT})
    found = scan(me).json()
    assert (found["name"], found["unit_grams"], found["kcal"], found["carbs_g"]) == ("משקה קפה", 350, 37, 2.1)
    assert found["sodium_mg"] == 81
    # What the package doesn't say is unknown, not zero
    assert found["sugars_g"] is None
    assert asked[0].full_url.startswith(f"https://world.openfoodfacts.org/api/v2/product/{CODE}.json?")
    assert "SmartLift" in asked[0].get_header("User-agent")


def test_the_same_code_is_asked_once(me, monkeypatch):
    asked = answer(monkeypatch, {"status": 1, "product": PRODUCT})
    assert scan(me).status_code == scan(me).status_code == 200
    assert len(asked) == 1


@pytest.mark.parametrize("reply, status", [
    ({"status": 0}, 404),
    (HTTPError("", 404, "", None, None), 404),
    (HTTPError("", 429, "", None, None), 503),
    (URLError("down"), 503),
    (TimeoutError(), 503),
    (b"<html>not json", 503),
    ([], 503),
])
def test_when_there_is_no_product(me, monkeypatch, reply, status):
    answer(monkeypatch, reply)
    assert scan(me).status_code == status


def test_values_that_cannot_be_are_left_out(me, monkeypatch):
    wrong = {"product_name": "x" * 200, "product_quantity": 5000,
             "nutriments": {"energy-kcal_100g": 3700, "proteins_100g": -1, "fat_100g": "nan", "sugars_100g": "a lot"}}
    answer(monkeypatch, {"status": 1, "product": wrong})
    found = scan(me).json()
    assert len(found["name"]) == 80
    assert [found[key] for key in ("unit_grams", "kcal", "protein_g", "fat_g", "sugars_g")] == [None] * 5


@pytest.mark.parametrize("code", ["123", "123456789012345", "72901105772ab"])
def test_only_digits_reach_the_site(me, monkeypatch, code):
    asked = answer(monkeypatch, {"status": 0})
    assert scan(me, code).status_code == 422
    assert asked == []


def test_only_for_users_and_only_so_many(client, monkeypatch):
    asked = answer(monkeypatch, {"status": 0})
    assert scan(client).status_code == 401
    log_in(client)
    monkeypatch.setattr(food, "scans", Quota(2, 86400))
    assert [scan(client).status_code for _ in range(3)] == [404, 404, 429]
    assert len(asked) == 1


def test_the_whole_site_does_not_ask_too_much(me, monkeypatch):
    asked = answer(monkeypatch, {"status": 0})
    monkeypatch.setattr(barcode, "site_quota", Quota(1, 60))
    assert [scan(me, code).status_code for code in (CODE, "7290000066783")] == [404, 503]
    assert len(asked) == 1


def test_a_quota_fills_up_again():
    now = [0.0]
    quota = Quota(1, 60, clock=lambda: now[0])
    assert quota.take("a") and not quota.take("a") and quota.take("b")
    now[0] = 61
    assert quota.take("a")


def test_the_barcode_stays_with_the_product(me):
    bar = {"name": "Bar", "kcal": 380, "protein_g": 33, "carbs_g": 35, "fat_g": 12}
    saved = me.post("/foods/mine", json={**bar, "barcode": CODE}).json()
    assert saved["barcode"] == CODE
    # Fixing the product doesn't send it, and it stays
    assert me.put(f"/foods/mine/{saved['id']}", json={**bar, "name": "Bar 2"}).json()["barcode"] == CODE
    assert me.get("/foods/mine").json()[0]["barcode"] == CODE
    entry = {"day": datetime.now(timezone.utc).date().isoformat(), "user_food_id": saved["id"], "amount": 50, "unit": "gram"}
    assert me.post("/food-log", json=entry).status_code == 201
