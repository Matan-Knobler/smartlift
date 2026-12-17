"""Sharing goals with the coach: off by default, only the trainee changes it, only on an accepted link."""

from helpers import log_in


def request_a_coach(client) -> int:
    log_in(client, email="dana@example.com", role="coach")
    code = client.post("/coach-code").json()["coach_code"]
    log_in(client)
    return client.post("/coach-links", json={"code": code}).json()["id"]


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
