"""Sharing goals with the coach: off by default, only the trainee changes it, only on an accepted link."""

from helpers import log_in


def request_a_coach(client, **choice) -> int:
    log_in(client, email="dana@example.com", role="coach")
    code = client.post("/coach-code").json()["coach_code"]
    log_in(client)
    return client.post("/coach-links", json={"code": code, **choice}).json()["id"]


def accept(client, link_id: int) -> None:
    log_in(client, email="dana@example.com", role="coach")
    client.post(f"/coach-links/{link_id}/accept")
    log_in(client)


def shared_at(client):
    return client.get("/coach-links").json()[0]["goals_shared_at"]


def test_sharing_is_off_until_the_trainee_turns_it_on(client):
    link_id = request_a_coach(client)
    accept(client, link_id)
    assert shared_at(client) is None
    assert client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True}).status_code == 204
    first = shared_at(client)
    assert first is not None
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True})
    assert shared_at(client) == first
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": False})
    assert shared_at(client) is None


def test_a_waiting_request_shares_nothing(client):
    link_id = request_a_coach(client)
    assert client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True}).status_code == 404


def test_sharing_can_be_chosen_with_the_request_and_starts_when_the_coach_accepts(client):
    link_id = request_a_coach(client, share_goals=True)
    client.put("/goals/weight", json={"target_kg": 75.0})
    trainee_id = client.get("/me").json()["id"]
    # The coach didn't accept yet, so there is nothing to read
    log_in(client, email="dana@example.com", role="coach")
    assert client.get(f"/trainees/{trainee_id}/goals").status_code == 404
    accept(client, link_id)
    assert shared_at(client) is not None
    log_in(client, email="dana@example.com", role="coach")
    assert client.get(f"/trainees/{trainee_id}/goals").json()["weight"]["target_kg"] == 75.0
    log_in(client)
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": False})
    assert shared_at(client) is None


def test_the_coach_cannot_turn_it_on(client):
    link_id = request_a_coach(client)
    accept(client, link_id)
    log_in(client, email="dana@example.com", role="coach")
    assert client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True}).status_code == 403


def test_another_trainee_cannot_reach_the_link(client):
    link_id = request_a_coach(client)
    accept(client, link_id)
    log_in(client, email="ron@example.com")
    assert client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True}).status_code == 404


def set_up_goal_and_get_trainee_id(client, link_id: int) -> int:
    """The trainee saves a goal, and the coach's list tells which trainee id to ask about."""
    client.put("/goals/strength/1", json={"target_kg": 120.0})
    log_in(client, email="dana@example.com", role="coach")
    trainee_id = client.get("/coach-links").json()[0]["trainee_id"]
    log_in(client)
    return trainee_id


def test_the_coach_reads_goals_only_while_they_are_shared(client):
    link_id = request_a_coach(client)
    accept(client, link_id)
    trainee_id = set_up_goal_and_get_trainee_id(client, link_id)
    log_in(client, email="dana@example.com", role="coach")
    assert client.get(f"/trainees/{trainee_id}/goals").status_code == 403
    log_in(client)
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True})
    log_in(client, email="dana@example.com", role="coach")
    shared = client.get(f"/trainees/{trainee_id}/goals")
    assert shared.status_code == 200
    assert shared.json()["strength"][0]["target_kg"] == 120.0
    log_in(client)
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": False})
    log_in(client, email="dana@example.com", role="coach")
    assert client.get(f"/trainees/{trainee_id}/goals").status_code == 403


def test_another_coach_cannot_read_the_goals(client):
    link_id = request_a_coach(client)
    accept(client, link_id)
    trainee_id = set_up_goal_and_get_trainee_id(client, link_id)
    client.put(f"/coach-links/{link_id}/sharing", json={"share_goals": True})
    log_in(client, email="other@example.com", role="coach")
    assert client.get(f"/trainees/{trainee_id}/goals").status_code == 404
