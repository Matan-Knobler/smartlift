from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlmodel import Session, create_engine

# Relative to this file, so the server works from any folder
DB_PATH = Path(__file__).parent / "smartlift.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(DATABASE_URL)


# Next to this file, so migrations run the same from any folder
ALEMBIC_INI = Path(__file__).parent / "alembic.ini"


def run_migrations():
    """Bring the database up to the newest migration. Alembic is the only thing that creates or changes tables."""
    command.upgrade(Config(str(ALEMBIC_INI)), "head")


def get_session():
    """One session per request. yield keeps it open until the endpoint finishes."""
    with Session(engine) as session:
        yield session
