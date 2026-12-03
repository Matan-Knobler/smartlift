from sqlmodel import Session, SQLModel, create_engine, select

from models import Exercise
from seed import STARTER_EXERCISES, seed_exercises


def test_seed_runs_only_once():
    engine = create_engine("sqlite://")
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        seed_exercises(session)
        # A second start of the server must not add the same exercises again
        seed_exercises(session)
        count = len(session.exec(select(Exercise)).all())
    assert count == len(STARTER_EXERCISES)