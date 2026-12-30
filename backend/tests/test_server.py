"""The server as a whole: its address, its headers and what it sends."""

import main
from helpers import log_in


def test_read_root(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "SmartLift API is running"}


def test_api_docs_are_closed_on_a_deployed_server():
    assert main.docs_settings(secure=True) == {"docs_url": None, "redoc_url": None, "openapi_url": None}
    assert main.docs_settings(secure=False) == {}


def test_big_replies_are_compressed(client):
    log_in(client)
    assert client.get("/exercises").headers["content-encoding"] == "gzip"
    # A tiny reply is not worth compressing
    assert "content-encoding" not in client.get("/").headers


def test_api_replies_carry_security_headers(client):
    response = client.get("/exercises")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
