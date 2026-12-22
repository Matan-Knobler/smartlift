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
    assert client.get("/goals").json()["strength"] == [{"exercise_id": 1, "start_kg": None, "target_kg": 110.0, "achieved_at": None}]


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


def test_the_set_that_reaches_the_goal_is_reported_once(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    below = client.post("/sets", json={**VALID_SET, "weight_kg": 95.0}).json()
    assert below["goal_reached"] is False
    first = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    assert first["goal_reached"] is True
    # Only the first set that reaches it counts
    again = client.post("/sets", json={**VALID_SET, "weight_kg": 105.0}).json()
    assert again["goal_reached"] is False
    assert client.get("/goals").json()["strength"][0]["achieved_at"] is not None


def test_the_achievement_stays_when_the_set_is_deleted(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    reached = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    client.delete(f"/sets/{reached['id']}")
    assert client.get("/goals").json()["strength"][0]["achieved_at"] is not None


def test_a_new_target_clears_the_achievement(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    client.post("/sets", json={**VALID_SET, "weight_kg": 100.0})
    client.put("/goals/strength/1", json={"target_kg": 120.0})
    assert client.get("/goals").json()["strength"][0]["achieved_at"] is None


def test_a_goal_in_another_exercise_is_not_reached(client):
    log_in(client)
    client.put("/goals/strength/2", json={"target_kg": 50.0})
    assert client.post("/sets", json={**VALID_SET, "weight_kg": 200.0}).json()["goal_reached"] is False


def test_a_warm_up_does_not_reach_a_goal(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    reached = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    achieved = lambda: client.get("/goals").json()["strength"][0]["achieved_at"]  # noqa: E731
    client.patch(f"/sets/{reached['id']}", json={"warmup": True})
    assert achieved() is None
    # And a goal can be set at a weight that was only a warm-up
    assert client.put("/goals/strength/1", json={"target_kg": 100.0}).status_code == 200
    client.patch(f"/sets/{reached['id']}", json={"warmup": False})
    assert achieved() is not None
