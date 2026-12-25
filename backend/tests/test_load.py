"""The server under a burst: what keeps it from failing when many people use it at once."""

import asyncio

from fastapi import Request

import turns
from database import MAX_CONNECTIONS
from helpers import log_in


def request(method: str, path: str) -> Request:
    return Request({"type": "http", "method": method, "path": path, "headers": []})


def test_the_two_lines_never_need_more_connections_than_there_are():
    assert turns.PASSWORD_AT_ONCE + turns.MAIN_AT_ONCE == MAX_CONNECTIONS


def test_a_line_of_logins_does_not_hold_up_a_saved_set():
    async def scenario():
        logins = [turns.take_turn(request("POST", "/login")) for _ in range(turns.PASSWORD_AT_ONCE)]
        for login in logins:
            await anext(login)
        waiting_login = turns.take_turn(request("POST", "/login"))
        saved_set = turns.take_turn(request("POST", "/sets"))
        next_login = asyncio.create_task(anext(waiting_login))
        await asyncio.wait_for(anext(saved_set), timeout=1)
        assert not next_login.done()
        # A login that finishes makes room for the one in line
        await anext(logins[0], None)
        await asyncio.wait_for(next_login, timeout=1)
        for turn in (logins[1], waiting_login, saved_set):
            await anext(turn, None)

    asyncio.run(scenario())


def test_a_password_request_that_waits_too_long_is_turned_away(client, monkeypatch):
    log_in(client)
    # A line with no free place, and no patience
    monkeypatch.setattr(turns, "password_line", asyncio.Semaphore(0))
    monkeypatch.setattr(turns, "PASSWORD_WAIT_SECONDS", 0.05)
    refused = client.post("/login", json={"email": "a@example.com", "password": "password-123"})
    assert refused.status_code == 503 and refused.json() == {"detail": turns.BUSY}
    # Everything that doesn't check a password goes on as usual
    assert client.get("/exercises").status_code == 200


def test_the_exercise_list_is_not_sent_again_when_the_browser_has_it(client):
    log_in(client)
    first = client.get("/exercises")
    assert first.status_code == 200 and first.headers["content-encoding"] == "gzip"
    again = client.get("/exercises", headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304 and again.content == b""
    plain = client.get("/exercises", headers={"Accept-Encoding": "identity"})
    assert plain.json() == first.json() and "content-encoding" not in plain.headers
