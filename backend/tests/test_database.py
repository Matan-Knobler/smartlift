import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from datetime import datetime, timezone

from models import User, Workout, WorkoutSet


def test_database_refuses_a_set_that_points_nowhere():
    """The database itself checks the links, not only the endpoint code."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        # No user, exercise or workout exists, so every link in this row is broken
        session.add(WorkoutSet(exercise_id=1, weight_kg=50, reps=5, user_id=1, workout_id=1))
        with pytest.raises(IntegrityError):
            session.commit()


def test_database_allows_only_one_running_workout_per_user():
    """Two workouts without an end time for one user: the index refuses the second, whatever the code does."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(User(email="a@example.com", hashed_password="x", role="trainee"))
        session.commit()
        session.add(Workout(user_id=1, started_at=now))
        session.commit()
        session.add(Workout(user_id=1, started_at=now))
        with pytest.raises(IntegrityError):
            session.commit()


def test_finished_workouts_do_not_count_as_running():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(User(email="a@example.com", hashed_password="x", role="trainee"))
        session.commit()
        for _ in range(3):
            session.add(Workout(user_id=1, started_at=now, ended_at=now))
        session.add(Workout(user_id=1, started_at=now))
        session.commit()


def test_database_file_uses_wal(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'wal.db'}")
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"
