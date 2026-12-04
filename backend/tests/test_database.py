import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, create_engine

# Importing database registers the switch that turns foreign keys on
import database  # noqa: F401
from models import WorkoutSet


def test_database_refuses_a_set_that_points_nowhere():
    """The database itself checks the links, not only the endpoint code."""
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        # No user, exercise or workout exists, so every link in this row is broken
        session.add(WorkoutSet(exercise_id=1, weight_kg=50, reps=5, user_id=1, workout_id=1))
        with pytest.raises(IntegrityError):
            session.commit()
