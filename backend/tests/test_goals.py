"""Weight and strength goals: saving, updating, deleting, limits, and that each user reaches only their own."""

from helpers import VALID_SET, log_in


def test_a_new_user_has_no_goals(client):
    log_in(client)
    assert client.get("/goals").json() == {"weight": None, "strength": []}


def test_goals_need_a_login(client):
    assert client.get("/goals").status_code == 401
    assert client.put("/goals/weight", json={"target_kg": 75.0}).status_code == 401
    assert client.put("/goals/strength/1", json={"target_kg": 100.0}).status_code == 401


def test_the_start_weight_is_kept_when_the_target_changes(client):
    log_in(client)
    client.put("/profile", json={"weight_kg": 80.0})
    client.put("/goals/weight", json={"target_kg": 75.0})
    client.put("/profile", json={"weight_kg": 78.0})
    saved = client.put("/goals/weight", json={"target_kg": 72.0}).json()
    assert saved == {"start_kg": 80.0, "target_kg": 72.0}


def test_saving_twice_keeps_one_strength_goal(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    client.put("/goals/strength/1", json={"target_kg": 110.0})
    assert client.get("/goals").json()["strength"] == [{"exercise_id": 1, "start_kg": None, "target_kg": 110.0}]


def test_a_weight_already_lifted_is_refused(client):
    log_in(client)
    client.post("/sets", json=VALID_SET)  # 80 kg
    assert client.put("/goals/strength/1", json={"target_kg": 80.0}).status_code == 422
    assert client.put("/goals/strength/1", json={"target_kg": 90.0}).json()["start_kg"] == 80.0


def test_limits(client):
    log_in(client)
    for target in [29.0, 301.0]:
        assert client.put("/goals/weight", json={"target_kg": target}).status_code == 422
    for target in [0.0, 601.0]:
        assert client.put("/goals/strength/1", json={"target_kg": target}).status_code == 422
    assert client.put("/goals/strength/999999", json={"target_kg": 50.0}).status_code == 404


def test_each_user_reaches_only_their_own_goals(client):
    log_in(client)
    client.put("/goals/weight", json={"target_kg": 75.0})
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    log_in(client, email="dana@example.com")
    assert client.get("/goals").json() == {"weight": None, "strength": []}
    client.delete("/goals/weight")
    client.delete("/goals/strength/1")
    log_in(client)
    assert client.get("/goals").json()["weight"]["target_kg"] == 75.0
    assert len(client.get("/goals").json()["strength"]) == 1


def test_deleting(client):
    log_in(client)
    client.put("/goals/weight", json={"target_kg": 75.0})
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    assert client.delete("/goals/weight").status_code == 204
    assert client.delete("/goals/strength/1").status_code == 204
    assert client.get("/goals").json() == {"weight": None, "strength": []}
