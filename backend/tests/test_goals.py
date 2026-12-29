"""Weight and strength goals: saving, updating, deleting, limits, and that each user reaches only their own."""

from datetime import timedelta

import pytest
from sqlmodel import col, select

from database import get_session
from helpers import VALID_SET, count_queries, log_in
from main import app
from models import BodyWeight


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
    assert saved == {"start_kg": 80.0, "target_kg": 72.0, "achieved_at": None}


def weigh(client, kg, days_ago=0):
    """Saves a weight, then moves that weighing back in time. Returns whether it reached the goal."""
    reached = client.put("/profile", json={"weight_kg": kg}).json()["weight_goal_reached"]
    with next(app.dependency_overrides[get_session]()) as session:
        latest = session.exec(select(BodyWeight).order_by(col(BodyWeight.id).desc())).first()
        latest.measured_at -= timedelta(days=days_ago)
        session.add(latest)
        session.commit()
    return reached


def aim(client, kg):
    return client.put("/goals/weight", json={"target_kg": kg}).json()


def reached_at(client):
    return client.get("/goals").json()["weight"]["achieved_at"]


def test_losing_weight_is_reached_by_the_average_of_the_week(client):
    log_in(client)
    weigh(client, 80.0, days_ago=20)
    aim(client, 75.0)
    assert weigh(client, 77.0, days_ago=3) is False
    # One light morning: 75.5 on average with the one before it
    assert weigh(client, 74.0, days_ago=1) is False
    assert reached_at(client) is None
    assert weigh(client, 73.9) is True
    first = reached_at(client)
    assert first is not None
    # Said once, and it stays when the weight goes back up
    assert weigh(client, 74.0) is False
    assert weigh(client, 79.0) is False
    assert reached_at(client) == first


def test_gaining_weight_is_reached_from_below(client):
    log_in(client)
    weigh(client, 70.0, days_ago=20)
    aim(client, 75.1)
    assert weigh(client, 75.0, days_ago=9) is False
    # The only weighing of the week is enough
    assert weigh(client, 75.1) is True


def test_the_last_known_weight_counts_when_there_is_none_from_this_week(client):
    log_in(client)
    weigh(client, 80.0, days_ago=30)
    aim(client, 75.0)
    weigh(client, 76.0, days_ago=12)
    assert weigh(client, 76.0) is False
    assert weigh(client, 75.0, days_ago=10) is True


def test_a_goal_from_before_the_first_weighing_starts_at_that_weighing(client):
    log_in(client)
    assert aim(client, 75.0)["start_kg"] is None
    assert weigh(client, 70.0, days_ago=8) is False
    assert client.get("/goals").json()["weight"]["start_kg"] == 70.0
    assert weigh(client, 75.0) is True


def test_a_goal_in_the_other_direction_starts_from_today(client):
    log_in(client)
    weigh(client, 80.0, days_ago=30)
    aim(client, 75.0)
    assert weigh(client, 75.0, days_ago=10) is True
    # From losing to gaining: the old start of 80 would count 78 as reached at once
    assert aim(client, 78.0) == {"start_kg": 75.0, "target_kg": 78.0, "achieved_at": None}
    assert weigh(client, 76.0, days_ago=9) is False
    assert weigh(client, 78.0) is True


def test_staying_at_the_same_weight_is_never_reached(client):
    log_in(client)
    weigh(client, 80.0, days_ago=2)
    assert aim(client, 80.0)["start_kg"] == 80.0
    assert weigh(client, 80.5) is False
    assert weigh(client, 79.0) is False


def test_saving_the_same_target_again_keeps_the_achievement(client):
    log_in(client)
    weigh(client, 80.0, days_ago=10)
    aim(client, 75.0)
    weigh(client, 75.0)
    assert aim(client, 75.0)["achieved_at"] is not None
    assert aim(client, 74.0)["achieved_at"] is None


def test_saving_the_profile_without_a_weight_reaches_nothing(client):
    log_in(client)
    weigh(client, 80.0, days_ago=10)
    aim(client, 75.0)
    assert client.put("/profile", json={"height_cm": 180}).json()["weight_goal_reached"] is False


def test_saving_twice_keeps_one_strength_goal(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    client.put("/goals/strength/1", json={"target_kg": 110.0})
    assert client.get("/goals").json()["strength"] == [{"exercise_id": 1, "start_kg": None, "target_kg": 110.0, "achieved_at": None, "best_kg": None}]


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


def achieved_at(client):
    return client.get("/goals").json()["strength"][0]["achieved_at"]


def test_deleting_the_only_set_that_reached_it_takes_the_achievement_back(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    reached = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    client.delete(f"/sets/{reached['id']}")
    assert achieved_at(client) is None


@pytest.mark.parametrize("remove", ["delete", "warm_up"])
def test_the_achievement_moves_to_the_next_set_that_lifts_the_target(client, remove):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 100.0})
    first = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    client.post("/sets", json={**VALID_SET, "weight_kg": 90.0})
    second = client.post("/sets", json={**VALID_SET, "weight_kg": 105.0}).json()
    if remove == "delete":
        client.delete(f"/sets/{first['id']}")
    else:
        client.patch(f"/sets/{first['id']}", json={"warmup": True})
    # The same moment, written "+00:00" by the set and "Z" by the goal
    assert achieved_at(client) == second["created_at"].replace("+00:00", "Z")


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


def test_deleting_a_typo_lowers_the_start_of_the_goal(client):
    log_in(client)
    client.post("/sets", json={**VALID_SET, "weight_kg": 60.0})
    typo = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    client.put("/goals/strength/1", json={"target_kg": 110.0})
    client.delete(f"/sets/{typo['id']}")
    assert client.get("/goals").json()["strength"][0]["start_kg"] == 60.0


def test_a_goal_shows_the_best_set_so_far_and_not_a_warmup_or_someone_elses(client):
    log_in(client, "other@example.com")
    client.post("/sets", json={**VALID_SET, "weight_kg": 200.0})
    log_in(client)
    assert client.get("/goals/strength/1/best").json() == {"best_kg": None}
    client.put("/goals/strength/1", json={"target_kg": 120.0})
    client.put("/goals/strength/2", json={"target_kg": 50.0})
    client.post("/sets", json={**VALID_SET, "weight_kg": 80.0})
    client.post("/sets", json={**VALID_SET, "weight_kg": 70.0})
    heavy = client.post("/sets", json={**VALID_SET, "weight_kg": 100.0}).json()
    client.patch(f"/sets/{heavy['id']}", json={"warmup": True})
    assert client.get("/goals/strength/1/best").json() == {"best_kg": 80.0}
    assert [goal["best_kg"] for goal in client.get("/goals").json()["strength"]] == [80.0, None]


def test_more_goals_do_not_cost_more_queries(client):
    log_in(client)
    client.put("/goals/strength/1", json={"target_kg": 120.0})
    one = count_queries(client, "/goals")
    for exercise_id in range(2, 7):
        client.put(f"/goals/strength/{exercise_id}", json={"target_kg": 120.0})
    assert count_queries(client, "/goals") == one


def test_weighing_in_keeps_the_rest_of_the_profile_and_can_reach_the_goal(client):
    assert client.post("/weighings", json={"weight_kg": 80.0}).status_code == 401
    log_in(client)
    client.put("/profile", json={"name": "Matan", "height_cm": 180, "weight_kg": 80.0})
    aim(client, 75.0)
    assert client.post("/weighings", json={"weight_kg": 76.0}).json() == {"weight_kg": 76.0, "weight_goal_reached": False}
    # The same day: a correction, not a second weighing
    assert client.post("/weighings", json={"weight_kg": 75.0}).json()["weight_goal_reached"] is True
    profile = client.get("/profile").json()
    assert (profile["name"], profile["height_cm"], profile["weight_kg"]) == ("Matan", 180, 75.0)
    for wrong in (29.9, 300.1, "80", None):
        assert client.post("/weighings", json={"weight_kg": wrong}).status_code == 422
