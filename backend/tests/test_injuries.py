"""Injuries: marking where it hurts, saying it stopped, and what a coach sees of it."""

import pytest
from fastapi.testclient import TestClient

from helpers import count_queries, log_in


def person(client, email, role="trainee"):
    browser = TestClient(client.app)
    log_in(browser, email, role=role)
    return browser


@pytest.fixture
def yossi(client):
    return person(client, "yossi@example.com")


@pytest.fixture
def dana(client):
    return person(client, "dana@example.com", role="coach")


def link_up(trainee, coach) -> int:
    """A request that the coach accepted. Returns the link's id."""
    code = coach.post("/coach-code").json()["coach_code"]
    link_id = trainee.post("/coach-links", json={"code": code}).json()["id"]
    coach.post(f"/coach-links/{link_id}/accept")
    return link_id


def hurting(coach):
    """The areas the coach sees for each trainee, by email."""
    return {link["email"]: link["injuries"] for link in coach.get("/coach-links").json()}


# The trainee's side

def test_marking_an_injury(yossi):
    response = yossi.post("/injuries", json={"area": "shoulder"})
    assert response.status_code == 201
    assert response.json()["area"] == "shoulder"
    assert [injury["area"] for injury in yossi.get("/injuries").json()] == ["shoulder"]


@pytest.mark.parametrize("body", [
    {"area": "elbowish"},
    {"area": ""},
    {"area": None},
    {},
    {"area": "knee", "user_id": 5},
    {"area": "knee", "resolved_at": "2026-01-01T00:00:00Z"},
])
def test_an_injury_needs_a_known_area_and_nothing_else(yossi, body):
    assert yossi.post("/injuries", json=body).status_code == 422
    assert yossi.get("/injuries").json() == []


def test_the_same_area_cannot_be_marked_twice(yossi):
    assert yossi.post("/injuries", json={"area": "knee"}).status_code == 201
    assert yossi.post("/injuries", json={"area": "knee"}).status_code == 409
    assert yossi.post("/injuries", json={"area": "lower_back"}).status_code == 201
    assert len(yossi.get("/injuries").json()) == 2


def test_an_area_can_hurt_again_after_it_stopped(yossi):
    first = yossi.post("/injuries", json={"area": "knee"}).json()["id"]
    assert yossi.post(f"/injuries/{first}/resolve").status_code == 204
    assert yossi.get("/injuries").json() == []
    assert yossi.post("/injuries", json={"area": "knee"}).status_code == 201


def test_resolving_twice_is_fine(yossi):
    injury_id = yossi.post("/injuries", json={"area": "hip"}).json()["id"]
    assert yossi.post(f"/injuries/{injury_id}/resolve").status_code == 204
    assert yossi.post(f"/injuries/{injury_id}/resolve").status_code == 204
    assert yossi.get("/injuries").json() == []


def test_injuries_are_listed_oldest_first(yossi):
    for area in ["wrist", "neck", "ankle"]:
        yossi.post("/injuries", json={"area": area})
    assert [injury["area"] for injury in yossi.get("/injuries").json()] == ["wrist", "neck", "ankle"]


def test_an_injury_belongs_to_its_owner(client, yossi):
    noa = person(client, "noa@example.com")
    injury_id = yossi.post("/injuries", json={"area": "lower_back"}).json()["id"]
    assert noa.get("/injuries").json() == []
    # Someone else's injury answers like one that isn't there, and stays open
    assert noa.post(f"/injuries/{injury_id}/resolve").status_code == 404
    assert len(yossi.get("/injuries").json()) == 1
    # Both can mark the same area: the rule is per person
    assert noa.post("/injuries", json={"area": "lower_back"}).status_code == 201


@pytest.mark.parametrize("injury_id", [999, 0, -1])
def test_resolving_an_injury_that_does_not_exist(yossi, injury_id):
    assert yossi.post(f"/injuries/{injury_id}/resolve").status_code in (404, 422)


@pytest.mark.parametrize("method, path", [
    ("POST", "/injuries"),
    ("GET", "/injuries"),
    ("POST", "/injuries/1/resolve"),
])
def test_injuries_need_login(client, method, path):
    assert client.request(method, path, json={"area": "knee"}).status_code == 401


# The coach's side

def test_a_coach_sees_the_open_injuries_of_a_trainee(dana, yossi):
    link_up(yossi, dana)
    shoulder = yossi.post("/injuries", json={"area": "shoulder"}).json()["id"]
    yossi.post("/injuries", json={"area": "knee"})
    assert hurting(dana) == {"yossi@example.com": ["shoulder", "knee"]}
    yossi.post(f"/injuries/{shoulder}/resolve")
    assert hurting(dana) == {"yossi@example.com": ["knee"]}


def test_a_coach_sees_nothing_before_accepting(dana, yossi):
    code = dana.post("/coach-code").json()["coach_code"]
    yossi.post("/coach-links", json={"code": code})
    yossi.post("/injuries", json={"area": "knee"})
    assert hurting(dana) == {"yossi@example.com": []}


def test_a_coach_loses_sight_of_injuries_when_the_link_ends(dana, yossi):
    link_id = link_up(yossi, dana)
    yossi.post("/injuries", json={"area": "knee"})
    yossi.delete(f"/coach-links/{link_id}")
    assert hurting(dana) == {}


def test_another_coach_sees_nothing(client, dana, yossi):
    link_up(yossi, dana)
    yossi.post("/injuries", json={"area": "knee"})
    ron = person(client, "ron@example.com", role="coach")
    assert hurting(ron) == {}


def test_the_trainees_own_list_has_no_injuries_of_the_coach_view(dana, yossi):
    # The trainee's list shows the coach, whose injuries are not a trainee's business
    link_up(yossi, dana)
    dana.post("/injuries", json={"area": "lower_back"})
    assert hurting(yossi) == {"dana@example.com": []}


def test_listing_links_sends_the_same_queries_for_one_injured_trainee_or_many(client, dana, yossi):
    link_up(yossi, dana)
    yossi.post("/injuries", json={"area": "knee"})
    with_one = count_queries(dana, "/coach-links")
    for number in range(5):
        trainee = person(client, f"trainee{number}@example.com")
        link_up(trainee, dana)
        trainee.post("/injuries", json={"area": "lower_back"})
        trainee.post("/injuries", json={"area": "hip"})
    assert len(dana.get("/coach-links").json()) == 6
    assert count_queries(dana, "/coach-links") == with_one
