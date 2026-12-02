from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from config import SECRET_KEY
from database import get_session
from main import app
from security import ALGORITHM, create_access_token


@pytest.fixture
def client():
    """A test client backed by a fresh in-memory database, so every test starts empty."""
    # An in-memory database lives inside one connection, so share that single
    # connection across threads and requests instead of opening new ones
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)

    def get_test_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = get_test_session
    yield TestClient(app)
    app.dependency_overrides.clear()


# Tests copy this and change one field, e.g. {**VALID_SET, "reps": "5"}
VALID_SET = {"exercise": "Squat", "weight_kg": 80, "reps": 5}
VALID_USER = {"email": "Matan@Example.com", "password": "mypassword1", "role": "trainee"}


def login_headers(client, email="matan@example.com"):
    """Sign up, log in, and return the header that proves who we are."""
    client.post("/users", json={**VALID_USER, "email": email})
    response = client.post("/login", json={"email": email, "password": "mypassword1"})
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_read_root(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {"message": "SmartLift API is running"}


def test_get_sets_empty(client):
    response = client.get("/sets", headers=login_headers(client))
    assert response.status_code == 200
    assert response.json() == []


def test_create_set(client):
    response = client.post("/sets", json=VALID_SET, headers=login_headers(client))
    assert response.status_code == 201
    assert response.json()["exercise"] == "Squat"
    assert response.json()["id"] == 1


def test_created_set_appears_in_list(client):
    headers = login_headers(client)
    client.post("/sets", json=VALID_SET, headers=headers)
    response = client.get("/sets", headers=headers)
    assert len(response.json()) == 1


def test_weight_rounds_to_quarter(client):
    response = client.post(
        "/sets", json={**VALID_SET, "weight_kg": 62.4}, headers=login_headers(client)
    )
    assert response.json()["weight_kg"] == 62.5


def test_small_weight_rounds_up(client):
    response = client.post(
        "/sets", json={**VALID_SET, "weight_kg": 0.1}, headers=login_headers(client)
    )
    assert response.json()["weight_kg"] == 0.25


def test_reject_string_number(client):
    response = client.post(
        "/sets", json={**VALID_SET, "reps": "5"}, headers=login_headers(client)
    )
    assert response.status_code == 422


def test_reject_unknown_field(client):
    # Includes trying to choose the owner: user_id must come from the token
    response = client.post(
        "/sets", json={**VALID_SET, "user_id": 2}, headers=login_headers(client)
    )
    assert response.status_code == 422


def test_reject_nan_weight(client):
    # Sent as raw text, because NaN is not standard JSON
    body = '{"exercise": "Squat", "weight_kg": NaN, "reps": 5}'
    headers = {**login_headers(client), "Content-Type": "application/json"}
    response = client.post("/sets", content=body, headers=headers)
    assert response.status_code == 422


def test_delete_set(client):
    headers = login_headers(client)
    client.post("/sets", json=VALID_SET, headers=headers)
    response = client.delete("/sets/1", headers=headers)
    assert response.status_code == 204
    assert client.get("/sets", headers=headers).json() == []


def test_delete_missing_set(client):
    response = client.delete("/sets/999", headers=login_headers(client))
    assert response.status_code == 404


def test_delete_huge_id(client):
    response = client.delete("/sets/99999999999999999999", headers=login_headers(client))
    assert response.status_code == 422


# Each user only reaches their own sets


def test_sets_require_login(client):
    response = client.get("/sets")
    assert response.status_code == 401


def test_users_only_see_their_own_sets(client):
    matan = login_headers(client)
    dana = login_headers(client, "dana@example.com")
    client.post("/sets", json=VALID_SET, headers=matan)
    response = client.get("/sets", headers=dana)
    assert response.json() == []


def test_cannot_delete_someone_elses_set(client):
    matan = login_headers(client)
    dana = login_headers(client, "dana@example.com")
    client.post("/sets", json=VALID_SET, headers=matan)
    # The same 404 as a missing set, so Dana can't even tell it exists
    response = client.delete("/sets/1", headers=dana)
    assert response.status_code == 404
    assert len(client.get("/sets", headers=matan).json()) == 1


def test_create_user(client):
    response = client.post("/users", json=VALID_USER)
    assert response.status_code == 201
    assert response.json()["email"] == "matan@example.com"
    # Exactly these fields: no password and no hash in the reply
    assert set(response.json()) == {"id", "email", "role"}


def test_reject_duplicate_email(client):
    client.post("/users", json=VALID_USER)
    # Different letter case, same person
    response = client.post("/users", json={**VALID_USER, "email": "MATAN@example.com"})
    assert response.status_code == 409


def test_reject_short_password(client):
    response = client.post("/users", json={**VALID_USER, "password": "short"})
    assert response.status_code == 422


def test_reject_invalid_email(client):
    response = client.post("/users", json={**VALID_USER, "email": "not-an-email"})
    assert response.status_code == 422


def test_reject_unknown_role(client):
    # Nobody may sign themselves up with powers that don't exist
    response = client.post("/users", json={**VALID_USER, "role": "admin"})
    assert response.status_code == 422


def test_login_returns_token(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "matan@example.com", "password": "mypassword1"}
    )
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    assert response.json()["access_token"]


def test_login_email_ignores_case(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "MATAN@example.com", "password": "mypassword1"}
    )
    assert response.status_code == 200


def test_login_wrong_password(client):
    client.post("/users", json=VALID_USER)
    response = client.post(
        "/login", json={"email": "matan@example.com", "password": "wrongpass1"}
    )
    assert response.status_code == 401


def test_login_unknown_email(client):
    client.post("/users", json=VALID_USER)
    wrong_password = client.post(
        "/login", json={"email": "matan@example.com", "password": "wrongpass1"}
    )
    unknown_email = client.post(
        "/login", json={"email": "nobody@example.com", "password": "mypassword1"}
    )
    assert unknown_email.status_code == 401
    # Identical answers, so the endpoint can't reveal which emails have accounts
    assert unknown_email.json() == wrong_password.json()


def test_me_returns_logged_in_user(client):
    response = client.get("/me", headers=login_headers(client))
    assert response.status_code == 200
    assert response.json()["email"] == "matan@example.com"


def test_me_without_token(client):
    response = client.get("/me")
    assert response.status_code == 401


def test_me_with_token_signed_by_another_key(client):
    login_headers(client)
    expires_at = datetime.now(timezone.utc) + timedelta(days=1)
    # A well-formed token for user 1, signed by someone who doesn't know our key
    forged = jwt.encode({"sub": "1", "exp": expires_at}, "not-our-key" * 4, algorithm=ALGORITHM)
    response = client.get("/me", headers={"Authorization": f"Bearer {forged}"})
    assert response.status_code == 401


def test_me_with_expired_token(client):
    login_headers(client)
    expired_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    expired = jwt.encode({"sub": "1", "exp": expired_at}, SECRET_KEY, algorithm=ALGORITHM)
    response = client.get("/me", headers={"Authorization": f"Bearer {expired}"})
    assert response.status_code == 401


def test_me_for_user_that_does_not_exist(client):
    # A real, signed token, but for an account that isn't there
    token = create_access_token(999)
    response = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401