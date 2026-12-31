"""The analysis of a set's video: saving, replacing, reading it with the sets around it, and who may."""

from helpers import VALID_SET, log_in

FOUND = {"reps": [[], ["depth"], ["depth", "lean"]], "checked": True}


def add_set(client, **changes):
    return client.post("/sets", json={**VALID_SET, **changes}).json()["id"]


def finish_workout(client):
    workout = client.get("/workouts/current").json()
    assert client.post(f"/workouts/{workout['id']}/end").status_code == 200


def test_saved_and_read_with_the_other_sets(client):
    log_in(client)
    first, second = add_set(client), add_set(client)
    add_set(client, exercise_id=2)
    assert client.put(f"/sets/{second}/analysis", json=FOUND).status_code == 204
    assert client.get(f"/sets/{second}/analysis").json() == {
        "sets": [
            {"set_id": first, "reps": None, "checked": False},
            {"set_id": second, "reps": FOUND["reps"], "checked": True},
        ],
        "previous": [],
    }


def test_filming_again_replaces(client):
    log_in(client)
    one = add_set(client)
    client.put(f"/sets/{one}/analysis", json=FOUND)
    client.put(f"/sets/{one}/analysis", json={"reps": [[]], "checked": False})
    assert client.get(f"/sets/{one}/analysis").json()["sets"] == [{"set_id": one, "reps": [[]], "checked": False}]


def test_previous_workout(client):
    log_in(client)
    old = add_set(client)
    client.put(f"/sets/{old}/analysis", json=FOUND)
    finish_workout(client)
    # A workout without a video in between doesn't hide it
    add_set(client)
    finish_workout(client)
    new = add_set(client)
    assert client.get(f"/sets/{new}/analysis").json()["previous"] == ["depth", "lean"]


def test_only_the_owner(client):
    log_in(client)
    mine = add_set(client)
    client.put(f"/sets/{mine}/analysis", json=FOUND)
    log_in(client, email="other@example.com")
    assert client.get(f"/sets/{mine}/analysis").status_code == 404
    assert client.put(f"/sets/{mine}/analysis", json=FOUND).status_code == 404


def test_bad_input(client):
    log_in(client)
    one = add_set(client)
    for body in [{"reps": [], "checked": True}, {"reps": [["nonsense"]], "checked": True},
                 {"reps": [[]] * 101, "checked": True}, {"reps": [[]]}]:
        assert client.put(f"/sets/{one}/analysis", json=body).status_code == 422


def test_deleting_the_set_or_the_account(client):
    log_in(client)
    one, two = add_set(client), add_set(client)
    client.put(f"/sets/{one}/analysis", json=FOUND)
    client.put(f"/sets/{two}/analysis", json=FOUND)
    assert client.delete(f"/sets/{one}").status_code == 204
    assert client.post("/me/delete", json={"password": "mypassword1"}).status_code == 204
