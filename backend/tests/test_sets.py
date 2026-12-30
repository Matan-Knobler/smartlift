"""Adding, listing and deleting sets."""

from helpers import VALID_SET, count_queries, log_in


def test_get_sets_empty(client):
    log_in(client)
    response = client.get("/sets")
    assert response.status_code == 200
    assert response.json() == []


def test_create_set(client):
    log_in(client)
    response = client.post("/sets", json=VALID_SET)
    assert response.status_code == 201
    assert response.json()["exercise_id"] == 1
    assert response.json()["id"] == 1


def test_created_set_appears_in_list(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    response = client.get("/sets")
    assert len(response.json()) == 1


def test_weight_rounds_to_quarter(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "weight_kg": 62.4})
    assert response.json()["weight_kg"] == 62.5


def test_small_weight_rounds_up(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "weight_kg": 0.1})
    assert response.json()["weight_kg"] == 0.25


def test_reject_string_number(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "reps": "5"})
    assert response.status_code == 422


def test_reject_unknown_field(client):
    log_in(client)
    # Includes trying to choose the owner: user_id must come from the token
    response = client.post("/sets", json={**VALID_SET, "user_id": 2})
    assert response.status_code == 422


def test_reject_unknown_exercise(client):
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 999})
    assert response.status_code == 422


def test_reject_nan_weight(client):
    log_in(client)
    # Sent as raw text, because NaN is not standard JSON
    body = '{"exercise_id": 1, "weight_kg": NaN, "reps": 5}'
    response = client.post(
        "/sets", content=body, headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422


def test_delete_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    response = client.delete("/sets/1")
    assert response.status_code == 204
    assert client.get("/sets").json() == []


def test_delete_missing_set(client):
    log_in(client)
    response = client.delete("/sets/999")
    assert response.status_code == 404


def test_delete_huge_id(client):
    log_in(client)
    response = client.delete("/sets/99999999999999999999")
    assert response.status_code == 422


def test_id_limit_is_postgres_integer_limit(client):
    """PostgreSQL's INTEGER stops at 2147483647. One more must be refused before it reaches the
    database, where it would be a 500. The largest allowed id is simply not found."""
    log_in(client)
    assert client.delete("/sets/2147483648").status_code == 422
    assert client.delete("/sets/2147483647").status_code == 404


def test_exercise_id_in_body_has_the_same_limit(client):
    """A huge exercise_id in a new set is refused with a 422 too, not sent to the database."""
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 2147483648})
    assert response.status_code == 422
    response = client.post("/sets", json={**VALID_SET, "exercise_id": 2147483647})
    assert response.status_code == 422
    assert response.json()["detail"] == "Unknown exercise"


def test_client_id_with_a_nul_character_is_refused(client):
    """PostgreSQL text can't hold the NUL character (code 0): a 422, not a database error."""
    log_in(client)
    response = client.post("/sets", json={**VALID_SET, "client_id": "abcd\u0000efgh"})
    assert response.status_code == 422


# Each user only reaches their own sets


def test_sets_require_login(client):
    response = client.get("/sets")
    assert response.status_code == 401


def test_users_only_see_their_own_sets(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    # Logging in as Dana replaces Matan's cookie
    log_in(client, "dana@example.com")
    response = client.get("/sets")
    assert response.json() == []


def test_cannot_delete_someone_elses_set(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    log_in(client, "dana@example.com")
    # The same 404 as a missing set, so Dana can't even tell it exists
    response = client.delete("/sets/1")
    assert response.status_code == 404
    log_in(client)
    assert len(client.get("/sets").json()) == 1


def test_same_client_id_saves_the_set_once(client):
    log_in(client)
    body = {**VALID_SET, "client_id": "tap-0001-abcdef"}
    first = client.post("/sets", json=body)
    second = client.post("/sets", json=body)
    assert first.status_code == 201
    # The retry gets the set that was saved the first time, not a second one
    assert second.status_code == 200
    assert second.json()["id"] == first.json()["id"]
    assert len(client.get("/sets").json()) == 1


def test_different_client_ids_are_different_sets(client):
    log_in(client)
    client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"})
    client.post("/sets", json={**VALID_SET, "client_id": "tap-0002-abcdef"})
    assert len(client.get("/sets").json()) == 2


def test_sets_without_client_id_still_work_twice(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)
    client.post("/sets", json=VALID_SET)
    assert len(client.get("/sets").json()) == 2


def test_another_user_cannot_reuse_my_client_id(client):
    log_in(client, "a@example.com")
    mine = client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"}).json()
    client.post("/logout")
    log_in(client, "b@example.com")
    theirs = client.post("/sets", json={**VALID_SET, "client_id": "tap-0001-abcdef"}).json()
    # Same id from someone else is a new set for them, and never shows them mine
    assert theirs["id"] != mine["id"]
    assert len(client.get("/sets").json()) == 1


def test_listing_sets_sends_the_same_queries_for_one_set_or_many(client):
    # An N+1 bug does one extra query per row, so the count would grow with the rows
    log_in(client)
    client.post("/workouts")
    client.post("/sets", json=VALID_SET)
    with_one = count_queries(client, "/sets")
    for _ in range(11):
        client.post("/sets", json=VALID_SET)
    assert count_queries(client, "/sets") == with_one
