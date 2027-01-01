"""Fixtures pytest gives to every test file in this folder."""

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from routers import users
from routers.exercises import forget_exercise_list
import limits
from database import get_session
from login_limiter import LoginLimiter
from main import app
from seed import seed_exercises


@pytest.fixture(autouse=True)
def fresh_login_limiter(monkeypatch):
    """Every test starts with no failed logins. All test requests come from the same address,
    so without this, failures from earlier tests would add up and block later ones."""
    monkeypatch.setattr(users, "login_limiter", LoginLimiter())


@pytest.fixture(autouse=True)
def fresh_sign_up_tries(monkeypatch):
    """All the tests together sign up far more often than the site allows in an hour."""
    monkeypatch.setattr(limits, "sign_up_tries", limits.Quota(limits.SIGN_UPS_PER_HOUR, 60 * 60))


@pytest.fixture
def client():
    """A test client backed by a fresh in-memory database that holds only the starter exercises."""
    # An in-memory database lives inside one connection, so share that single
    # connection across threads and requests instead of opening new ones
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    # The same starter exercises as the real server, so sets have something to point to
    with Session(engine) as session:
        seed_exercises(session)

    def get_test_session():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = get_test_session
    forget_exercise_list()
    yield TestClient(app)
    app.dependency_overrides.clear()
