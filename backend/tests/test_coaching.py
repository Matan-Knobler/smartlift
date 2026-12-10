"""The rules the database itself keeps for links between coaches and trainees."""

from datetime import datetime, timezone

import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from models import CoachLink, User

NOW = datetime(2026, 12, 10, tzinfo=timezone.utc)
DANA, RON, YOSSI, NOA = 1, 2, 3, 4


@pytest.fixture
def session():
    """A fresh in-memory database with two coaches (Dana, Ron) and two trainees (Yossi, Noa)."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        for user_id, role in [(DANA, "coach"), (RON, "coach"), (YOSSI, "trainee"), (NOA, "trainee")]:
            session.add(User(id=user_id, email=f"{user_id}@example.com", hashed_password="x", role=role))
        session.commit()
        yield session


def test_trainee_cannot_have_two_open_links(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW))
    session.commit()
    session.add(CoachLink(coach_id=RON, trainee_id=YOSSI, created_at=NOW))
    with pytest.raises(IntegrityError):
        session.commit()


def test_trainee_can_come_back_after_the_link_ended(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW, ended_at=NOW))
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW))
    session.commit()


def test_coach_can_have_many_trainees(session):
    session.add(CoachLink(coach_id=DANA, trainee_id=YOSSI, created_at=NOW, accepted_at=NOW))
    session.add(CoachLink(coach_id=DANA, trainee_id=NOA, created_at=NOW, accepted_at=NOW))
    session.commit()


def test_two_coaches_cannot_share_a_code(session):
    session.get(User, DANA).coach_code = "K7M4PX2R"
    session.get(User, RON).coach_code = "K7M4PX2R"
    with pytest.raises(IntegrityError):
        session.commit()
