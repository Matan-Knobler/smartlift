import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from datetime import datetime, timezone

from models import Exercise, ExerciseFeel, User, Workout, WorkoutSet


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


def test_database_allows_one_answer_per_exercise_and_area_in_a_workout():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(User(email="a@example.com", hashed_password="x", role="trainee"))
        session.add(Exercise(name="Row", primary_muscle="lats", category="strength", level="beginner"))
        session.commit()
        session.add(Workout(user_id=1, started_at=now))
        session.commit()
        # The same exercise can have an answer for each injured area
        session.add(ExerciseFeel(workout_id=1, exercise_id=1, area="shoulder", hurt=True))
        session.add(ExerciseFeel(workout_id=1, exercise_id=1, area="elbow", hurt=False))
        session.commit()
        session.add(ExerciseFeel(workout_id=1, exercise_id=1, area="shoulder", hurt=False))
        with pytest.raises(IntegrityError):
            session.commit()


def test_database_file_uses_wal(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'wal.db'}")
    with engine.connect() as connection:
        assert connection.exec_driver_sql("PRAGMA journal_mode").scalar() == "wal"


def test_migration_turns_slept_badly_into_tired():
    """"poor_sleep" is gone as a choice, so the workouts that have it become "tired" and the others stay as they were."""
    import importlib.util
    from pathlib import Path

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    path = Path(__file__).parent.parent / "migrations" / "versions" / "a9c3e5b7d1f4_merge_poor_sleep_into_tired.py"
    spec = importlib.util.spec_from_file_location("merge_poor_sleep", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    now = datetime.now(timezone.utc)
    with Session(engine) as session:
        session.add(User(email="a@example.com", hashed_password="x", role="trainee"))
        session.commit()
        for readiness in ["poor_sleep", "tired", "injured", None]:
            session.add(Workout(user_id=1, started_at=now, ended_at=now, readiness=readiness))
        session.commit()
    with engine.begin() as connection:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
    with Session(engine) as session:
        assert [w.readiness for w in session.query(Workout).order_by(Workout.id)] == ["tired", "tired", "injured", None]
